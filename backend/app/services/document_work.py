"""Orders for a PDF or Word file alone. The worker corrects the original and uploads the finished file.

That exact file is what the client gets, so its layout, tables and images survive.
"""

import hashlib
import zipfile
from datetime import UTC, datetime
from io import BytesIO
from pathlib import PurePath

from sqlalchemy import select

from app import audit
from app.core import orchestration
from app.core.errors import Conflict, DomainError, NotFound
from app.models import MediaFile, User
from app.models.enums import (
    EDITABLE_ASSIGNMENT_STATUSES,
    AssignmentRole,
    AssignmentStatus,
    MediaKind,
    OrderStatus,
    ScanStatus,
    UserRole,
)
from app.models.production import OrderIntake, RevisionRequest, WorkFile
from app.services import assignments, uploads
from app.services.intake import document_only

MAX_BYTES = 20_000_000
MIMES = {
    "pdf": "application/pdf",
    "docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
}


def files_for(db, order_id) -> list[WorkFile]:
    return list(db.scalars(select(WorkFile).where(WorkFile.order_id == order_id).order_by(WorkFile.format)))


def _originals(db, order_id) -> list[MediaFile]:
    return list(
        db.scalars(
            select(MediaFile)
            .where(
                MediaFile.order_id == order_id,
                MediaFile.kind.in_([MediaKind.SOURCE_TRANSCRIPT, MediaKind.WORKING]),
                MediaFile.scan_status == ScanStatus.CLEAN,
            )
            .order_by(MediaFile.created_at)
        )
    )


def _can_edit(user: User, task) -> bool:
    mine = task.worker_id == user.id or user.role == UserRole.SUPER_ADMIN
    return mine and task.status in EDITABLE_ASSIGNMENT_STATUSES


def brief(db, user, task_id) -> dict:
    """What the client asked for, what must change, and for document work the files themselves."""
    task = assignments.get_scoped(db, user, task_id)
    assignments.require_content_access(task)
    order = task.order
    intake = db.scalar(select(OrderIntake).where(OrderIntake.order_id == order.id))
    revision = db.scalar(
        select(RevisionRequest)
        .where(RevisionRequest.order_id == order.id, RevisionRequest.status == "approved")
        .order_by(RevisionRequest.created_at.desc())
        .limit(1)
    )
    is_document = document_only(db, order)
    return {
        "document_work": is_document,
        "status": task.status.value,
        "reference": order.reference,
        "matter_name": order.matter_name or order.reference,
        "client_notes": (intake.details.get("reference_notes") or "") if intake else "",
        "return_note": task.return_note,
        "revision": {"reason": revision.reason, "notes": revision.decision_notes} if revision else None,
        "originals": [
            {"id": str(m.id), "format": "pdf" if m.mime_type == MIMES["pdf"] else "docx", "size_bytes": m.size_bytes}
            for m in (_originals(db, order.id) if is_document else [])
        ],
        "finished": [
            {"format": f.format, "name": f.name, "size_bytes": f.size_bytes, "uploaded_at": f.updated_at}
            for f in (files_for(db, order.id) if is_document else [])
        ],
        "can_edit": is_document and _can_edit(user, task),
    }


def original(db, user, task_id, media_id) -> tuple[bytes, str, str]:
    task = assignments.get_scoped(db, user, task_id)
    assignments.require_content_access(task)
    found = _originals(db, task.order_id)
    media = next((m for m in found if m.id == media_id), None)
    if media is None:
        raise NotFound("File not found")
    data = uploads.read_document(media)
    audit.record(db, actor_id=user.id, action="media.viewed", entity_type="media_file", entity_id=media.id)
    db.commit()
    kind = "pdf" if media.mime_type == MIMES["pdf"] else "docx"
    number = f"-{found.index(media) + 1}" if len(found) > 1 else ""
    return data, media.mime_type, f"{task.order.reference}-original{number}.{kind}"


def finished(db, user, task_id, kind) -> tuple[bytes, str, str]:
    task = assignments.get_scoped(db, user, task_id)
    assignments.require_content_access(task)
    row = db.scalar(select(WorkFile).where(WorkFile.order_id == task.order_id, WorkFile.format == kind))
    if row is None:
        raise NotFound("File not found")
    return row.data, MIMES[kind], f"{task.order.reference}-finished.{kind}"


def _editable(db, user, task_id):
    task = assignments.get_scoped(db, user, task_id)
    if not document_only(db, task.order):
        raise Conflict("This task is done in the transcript editor")
    if not _can_edit(user, task):
        raise Conflict("This task is not open for changes", code="NOT_EDITABLE")
    return task


def _check_opens(kind: str, data: bytes) -> None:
    """Refuse a file the client would not be able to open."""
    try:
        if kind == "pdf":
            import pymupdf

            with pymupdf.open(stream=data, filetype="pdf") as pdf:
                if pdf.needs_pass:
                    raise DomainError("Remove the password from this PDF first", code="FILE_LOCKED")
                usable = pdf.is_pdf and pdf.page_count > 0
        else:
            from docx import Document

            with zipfile.ZipFile(BytesIO(data)) as archive:
                usable = sum(info.file_size for info in archive.infolist()) <= 200_000_000
            if usable:
                Document(BytesIO(data))
    except DomainError:
        raise
    except Exception as exc:
        raise DomainError("This file can't be opened. Save it again and retry.", code="FILE_UNREADABLE") from exc
    if not usable:
        raise DomainError("This file can't be opened. Save it again and retry.", code="FILE_UNREADABLE")


def upload(db, user, task_id, name: str, data: bytes) -> None:
    """Keep one finished Word file and one finished PDF. A new upload replaces the last of its kind."""
    task = _editable(db, user, task_id)
    name = PurePath(name.replace("\\", "/")).name.strip()[-200:]
    kind = PurePath(name).suffix.lower().lstrip(".")
    if kind not in MIMES:
        raise DomainError("Upload the finished document as Word (.docx) or PDF", code="FILE_TYPE")
    if not data:
        raise DomainError("This file is empty", code="FILE_EMPTY")
    if not uploads.scan([data]):
        raise DomainError("This file was rejected by the security check", code="FILE_INFECTED")
    _check_opens(kind, data)
    row = db.scalar(select(WorkFile).where(WorkFile.order_id == task.order_id, WorkFile.format == kind))
    if row is None:
        row = WorkFile(order_id=task.order_id, format=kind)
        db.add(row)
    row.name, row.size_bytes, row.data, row.uploaded_by = name, len(data), data, user.id
    row.checksum = hashlib.sha256(data).hexdigest()
    row.updated_at = datetime.now(UTC)
    audit.record(
        db, actor_id=user.id, action="document.uploaded", entity_type="assignment", entity_id=task.id,
        meta={"format": kind, "checksum": row.checksum},
    )  # fmt: skip
    db.commit()


def remove(db, user, task_id, kind) -> None:
    task = _editable(db, user, task_id)
    row = db.scalar(select(WorkFile).where(WorkFile.order_id == task.order_id, WorkFile.format == kind))
    if row is None:
        raise NotFound("File not found")
    audit.record(
        db, actor_id=user.id, action="document.removed", entity_type="assignment", entity_id=task.id,
        meta={"format": kind, "checksum": row.checksum},
    )  # fmt: skip
    db.delete(row)
    db.commit()


def submit(db, user, task_id, *, checked: bool) -> None:
    """Send the finished file to the admin, who is the second pair of eyes on document work."""
    task = _editable(db, user, task_id)
    if task.role != AssignmentRole.PROOFREADER:
        raise Conflict("This task can't be submitted here")
    if not checked:
        raise DomainError("Confirm you checked the whole document", code="DECLARATION_REQUIRED")
    if not files_for(db, task.order_id):
        raise DomainError("Upload the finished document first", code="FILE_REQUIRED")
    order = task.order
    if order.status == OrderStatus.DRAFT_IN_PROGRESS:
        orchestration.transition(order, OrderStatus.VERIFICATION)
    # Work an admin sent back never left this status.
    if order.status != OrderStatus.INDEPENDENT_QA:
        orchestration.transition(order, OrderStatus.INDEPENDENT_QA)
    task.status = AssignmentStatus.SUBMITTED_QA
    task.submitted_at = datetime.now(UTC)
    task.verification_declared = True
    task.return_note = None
    audit.record(db, actor_id=user.id, action="document.submitted", entity_type="assignment", entity_id=task.id)
    db.commit()


def deliverable(db, admin, order) -> dict:
    """The finished files as a client delivery, unchanged."""
    from app.services.intake import require_payment, require_recordings

    require_payment(db, order)
    require_recordings(db, order)
    if order.redacted_copy_required:
        raise Conflict("Redacted copies are not available for document orders")
    rows = files_for(db, order.id)
    if not rows:
        raise Conflict("The worker has not uploaded a finished document")
    checksums = [row.checksum for row in rows]
    return {
        "files": {row.format: row.data for row in rows},
        "source_hash": hashlib.sha256("".join(checksums).encode()).hexdigest(),
        "snapshot": {
            "document_work": True,
            "originals": [{"id": str(m.id), "checksum": m.checksum} for m in _originals(db, order.id)],
            "matter_name": order.matter_name,
            "transcript": [],
        },
        "volumes": [],
        "lint": None,
    }
