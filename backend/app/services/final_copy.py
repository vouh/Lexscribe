"""The client's final copy: extra files added by an admin, and sending everything by email."""

import base64
import hashlib
import re
from pathlib import PurePath

from sqlalchemy import func, select

from app import audit
from app.core.config import get_settings
from app.core.errors import Conflict, DomainError, NotFound
from app.models import EmailOutbox, User
from app.models.enums import UserStatus
from app.models.production import DeliveryAttachment, DeliveryVersion

MB = 1024 * 1024
MAX_FILE = 10 * MB
MAX_TOTAL = 20 * MB
MAX_EMAIL = 25 * MB  # the provider allows 40 MB once the files are encoded
MIMES = {
    ".pdf": "application/pdf",
    ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    ".xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".png": "image/png",
    ".txt": "text/plain",
}


def _clean_name(name: str) -> str:
    name = re.sub(r'[\x00-\x1f\x7f"<>|:*?]', "", PurePath(name.replace("\\", "/")).name).strip()
    suffix = PurePath(name).suffix.lower()
    if suffix not in MIMES or not PurePath(name).stem.strip(". "):
        raise DomainError("Attach a PDF, Word, Excel, JPG, PNG or text file", code="FILE_TYPE")
    return name[: 200 - len(suffix)] + suffix if len(name) > 200 else name


def attach(db, admin, order, version_id, name: str, data: bytes) -> None:
    from app.services import uploads
    from app.services.delivery import latest

    newest = latest(db, order.id)
    if newest is None or newest.id != version_id:
        raise Conflict("Files can only be added to the newest version")
    name = _clean_name(name)
    if not data:
        raise DomainError("This file is empty", code="FILE_EMPTY")
    if len(data) > MAX_FILE:
        raise DomainError("Each file must be 10 MB or smaller", code="FILE_TOO_LARGE")
    held = select(DeliveryAttachment).where(DeliveryAttachment.delivery_id == version_id).subquery()
    used = db.scalar(select(func.coalesce(func.sum(held.c.size_bytes), 0)))
    if used + len(data) > MAX_TOTAL:
        raise DomainError("The attachments on one transcript can be 20 MB in total", code="FILE_TOO_LARGE")
    if db.scalar(select(held.c.id).where(func.lower(held.c.name) == name.lower())):
        raise Conflict("A file with this name is already attached")
    if not uploads.scan([data]):
        raise DomainError("This file was rejected by the security check", code="FILE_INFECTED")
    row = DeliveryAttachment(
        delivery_id=version_id,
        name=name,
        size_bytes=len(data),
        checksum=hashlib.sha256(data).hexdigest(),
        data=data,
        added_by=admin.id,
    )
    db.add(row)
    db.flush()
    _record(db, admin, "delivery.file_attached", row)
    db.commit()


def listed(db, version_id) -> list[dict]:
    rows = db.execute(
        select(DeliveryAttachment.id, DeliveryAttachment.name, DeliveryAttachment.size_bytes)
        .where(DeliveryAttachment.delivery_id == version_id)
        .order_by(DeliveryAttachment.created_at)
    )
    return [{"id": str(r.id), "name": r.name, "size_bytes": r.size_bytes} for r in rows]


def find(db, version_id, attachment_id) -> DeliveryAttachment:
    row = db.get(DeliveryAttachment, attachment_id)
    if row is None or row.delivery_id != version_id:
        raise NotFound("File not found")
    return row


def detach(db, admin, order, version_id, attachment_id) -> None:
    version = db.get(DeliveryVersion, version_id)
    if version is None or version.order_id != order.id:
        raise NotFound("Delivery not found")
    row = find(db, version_id, attachment_id)
    if version.pushed_at is not None:
        raise Conflict("The client already has this file", code="ALREADY_PUSHED")
    _record(db, admin, "delivery.file_removed", row)
    db.delete(row)
    db.commit()


def _record(db, admin, action, row) -> None:
    audit.record(
        db, actor_id=admin.id, action=action, entity_type="delivery_version", entity_id=row.delivery_id,
        meta={"attachment_id": str(row.id), "checksum": row.checksum},
    )  # fmt: skip


def ready(db, order) -> DeliveryVersion | None:
    """The version the client can open now, or None while it is unpaid or not pushed."""
    from app.services import stages
    from app.services.delivery import latest

    return latest(db, order.id, pushed_only=True) if stages.client_can_open(db, order) else None


def queue_email(db, order, *, again=False) -> bool:
    """Email the final copy to the client in the caller's transaction. Automatic sends happen once per version."""
    from app.services import email_outbox

    version, client = ready(db, order), db.get(User, order.client_id)
    if version is None or not client or client.status != UserStatus.ACTIVE or not get_settings().resend_api_key:
        return False
    if version.emailed_at and not again:
        return False
    waiting = select(EmailOutbox.id).where(
        EmailOutbox.sent_at.is_(None), EmailOutbox.payload["delivery_id"].as_string() == str(version.id)
    )
    if db.scalar(waiting.limit(1)):
        return True
    email_outbox.enqueue(
        db, to=client.email, name=client.full_name, title=f"Your transcript for {order.reference} is ready",
        body="Your final copy is attached. You can also open it in your account.",
        href=f"/client/transcripts/{order.id}", kind="final_copy", delivery_id=str(version.id),
    )  # fmt: skip
    return True


def email_again(db, admin, order) -> None:
    if ready(db, order) is None:
        raise Conflict("The client can't open this transcript yet, so it can't be emailed", code="NOT_FINALISED")
    if not get_settings().resend_api_key:
        raise Conflict("Email sending is not set up on this server", code="EMAIL_NOT_CONFIGURED")
    if not queue_email(db, order, again=True):
        raise Conflict("This client's account is not active")
    audit.record(db, actor_id=admin.id, action="delivery.emailed", entity_type="order", entity_id=order.id)
    db.commit()


def email_files(db, version, order) -> list[dict] | None:
    """What to attach, or None when it is too large to email."""
    base = f"{order.reference}-v{version.version}"
    files = [(f"{base}.{kind}", data) for kind, data in (("pdf", version.pdf), ("docx", version.docx)) if data]
    files += [
        (a.name, a.data)
        for a in db.scalars(
            select(DeliveryAttachment)
            .where(DeliveryAttachment.delivery_id == version.id)
            .order_by(DeliveryAttachment.created_at)
        )
    ]
    if sum(len(data) for _, data in files) > MAX_EMAIL:
        return None
    return [{"filename": name, "content": base64.b64encode(data).decode()} for name, data in files]
