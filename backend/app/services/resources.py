"""Resource notes library — workers read published notes; admins add/edit (Dev 2)."""

from __future__ import annotations

import uuid

from sqlalchemy import or_, select
from sqlalchemy.orm import Session

from app import audit
from app.core.errors import Conflict, DomainError, Forbidden, NotFound
from app.models import User
from app.models.resources import ResourceNote
from app.schemas.resources import ResourceNoteIn, ResourceNoteOut, ResourceNotePatch


def _out(n: ResourceNote) -> ResourceNoteOut:
    return ResourceNoteOut.model_validate(n)


def list_published(db: Session, audience: str = "worker") -> list[ResourceNoteOut]:
    rows = db.scalars(
        select(ResourceNote)
        .where(
            ResourceNote.is_published.is_(True),
            ResourceNote.audience == audience,
            or_(ResourceNote.attachment_key.is_(None), ResourceNote.attachment_status == "clean"),
        )
        .order_by(ResourceNote.sort_order, ResourceNote.title)
    ).all()
    return [_out(r) for r in rows]


def list_all(db: Session) -> list[ResourceNoteOut]:
    rows = db.scalars(select(ResourceNote).order_by(ResourceNote.sort_order, ResourceNote.title)).all()
    return [_out(r) for r in rows]


def create(db: Session, actor: User, body: ResourceNoteIn) -> ResourceNoteOut:
    note = ResourceNote(
        id=uuid.uuid4(),
        title=body.title.strip(),
        body=body.body.strip(),
        category=(body.category or "general").strip().lower(),
        link_url=(body.link_url or "").strip() or None,
        sort_order=body.sort_order,
        is_published=body.is_published,
        created_by=actor.id,
        audience=body.audience,
        requires_acknowledgement=body.requires_acknowledgement,
    )
    db.add(note)
    audit.record(
        db,
        actor_id=actor.id,
        action="resource.created",
        entity_type="resource_note",
        entity_id=note.id,
        meta={"title": note.title},
    )
    db.commit()
    db.refresh(note)
    return _out(note)


def update(db: Session, actor: User, note_id: uuid.UUID, body: ResourceNotePatch) -> ResourceNoteOut:
    note = db.get(ResourceNote, note_id)
    if note is None:
        raise NotFound("Resource not found")
    changes: dict[str, str] = {}
    data = body.model_dump(exclude_unset=True)
    for key, value in data.items():
        if value is None and key != "link_url":
            raise DomainError(f"{key} cannot be empty")
        if key in {"title", "body", "category"} and isinstance(value, str):
            value = value.strip()
        if key == "link_url" and isinstance(value, str):
            value = value.strip() or None
        if key == "category" and isinstance(value, str):
            value = value.lower()
        old = getattr(note, key)
        if old != value:
            changes[key] = f"{old} -> {value}"
            setattr(note, key, value)
    if changes:
        audit.record(
            db,
            actor_id=actor.id,
            action="resource.updated",
            entity_type="resource_note",
            entity_id=note.id,
            meta=changes,
        )
        db.commit()
        db.refresh(note)
    return _out(note)


def delete(db: Session, actor: User, note_id: uuid.UUID) -> dict:
    note = db.get(ResourceNote, note_id)
    if note is None:
        raise NotFound("Resource not found")
    audit.record(
        db,
        actor_id=actor.id,
        action="resource.deleted",
        entity_type="resource_note",
        entity_id=note.id,
        meta={"title": note.title},
    )
    db.delete(note)
    db.commit()
    return {"ok": True, "deleted": True}


def delete_many(db: Session, actor: User, ids: list[uuid.UUID]) -> dict:
    ids = set(ids)
    notes = db.scalars(select(ResourceNote).where(ResourceNote.id.in_(ids)).with_for_update()).all()
    if len(notes) != len(ids):
        raise NotFound("Resource not found")
    for note in notes:
        audit.record(db, actor_id=actor.id, action="resource.deleted", entity_type="resource_note",
                     entity_id=note.id, meta={"title": note.title})
        db.delete(note)
    db.commit()
    return {"deleted": len(notes)}


def _note(db, note_id):
    note = db.scalar(select(ResourceNote).where(ResourceNote.id == note_id).with_for_update())
    if note is None:
        raise NotFound("Resource not found")
    return note


def start_upload(db, actor, note_id, body):
    from pathlib import PurePath

    from app.core.config import get_settings
    from app.security.signing import _r2_client, r2_configured

    if not r2_configured():
        raise Conflict("Private file storage is not configured", code="STORAGE_NOT_CONFIGURED")
    note = _note(db, note_id)
    name = PurePath(body.filename.replace("\\", "/")).name
    accepted = {
        ".pdf": "application/pdf",
        ".doc": "application/msword",
        ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        ".png": "image/png",
        ".jpg": "image/jpeg",
        ".jpeg": "image/jpeg",
        ".webp": "image/webp",
        ".mp3": "audio/mpeg",
        ".wav": "audio/wav",
        ".m4a": "audio/mp4",
        ".ogg": "audio/ogg",
    }
    if accepted.get(PurePath(name).suffix.lower()) != body.mime_type:
        raise DomainError("Choose a Word, PDF, image or audio file matching its file type")
    settings = get_settings()
    key = f"resources/{note.id}/quarantine/{uuid.uuid4().hex}{PurePath(name).suffix.lower()}"
    url = _r2_client().generate_presigned_url(
        "put_object",
        Params={
            "Bucket": settings.r2_bucket,
            "Key": key,
            "ContentType": body.mime_type,
            "ContentLength": body.size_bytes,
        },
        ExpiresIn=settings.presigned_url_ttl_seconds,
    )
    note.attachment_key, note.attachment_name = key, name
    note.attachment_mime, note.attachment_size = body.mime_type, body.size_bytes
    note.attachment_status, note.attachment_checksum = "pending", None
    audit.record(
        db,
        actor_id=actor.id,
        action="resource.upload_authorized",
        entity_type="resource_note",
        entity_id=note.id,
        meta={"filename": name, "audience": note.audience},
    )
    db.commit()
    return {"url": url, "headers": {"Content-Type": body.mime_type}}


def finish_upload(db, actor, note_id):
    from types import SimpleNamespace

    from app.core.config import get_settings
    from app.models.enums import MediaKind
    from app.security.signing import _r2_client
    from app.services.uploads import verify_object

    note = _note(db, note_id)
    if not note.attachment_key:
        raise Conflict("Upload a file first")
    if note.attachment_status == "clean":
        return _out(note)
    checksum, _, clean, etag = verify_object(
        SimpleNamespace(
            r2_key=note.attachment_key,
            size_bytes=note.attachment_size,
            kind=MediaKind.WORKING,
        )
    )
    if clean:
        settings = get_settings()
        final_key = note.attachment_key.replace("/quarantine/", "/published/")
        _r2_client().copy_object(
            Bucket=settings.r2_bucket,
            Key=final_key,
            CopySource={"Bucket": settings.r2_bucket, "Key": note.attachment_key},
            CopySourceIfMatch=etag,
        )
        note.attachment_key = final_key
    note.attachment_status, note.attachment_checksum = "clean" if clean else "infected", checksum
    audit.record(
        db,
        actor_id=actor.id,
        action="resource.upload_verified",
        entity_type="resource_note",
        entity_id=note.id,
        meta={"clean": clean, "checksum": checksum},
    )
    db.commit()
    return _out(note)


BUILTIN = "builtin/"  # a file that ships with the app, such as the transcript template examples


def open_file(db, user, note_id, audience=None, *, download=False):
    """A PDF or Word file's bytes, for showing on screen."""
    from types import SimpleNamespace

    from fastapi import Response

    from app.documents import template_examples
    from app.models.enums import ADMIN_ROLES, UserRole
    from app.services.uploads import read_document

    if audience == "client" and user.role not in {UserRole.CLIENT, UserRole.SUPER_ADMIN}:
        raise Forbidden("Client access required")
    if audience is None and user.role not in ADMIN_ROLES:
        raise Forbidden("Administrator access required")
    note = db.get(ResourceNote, note_id)
    if note is None or (audience and (not note.is_published or note.audience != audience)):
        raise NotFound("Resource not found")
    if not note.attachment_key or note.attachment_status != "clean":
        raise NotFound("No verified attachment is available")
    if note.attachment_key.startswith(BUILTIN):
        data = template_examples.pdf(note.attachment_key.removeprefix(BUILTIN))
    elif note.attachment_mime and note.attachment_mime.startswith("audio/"):
        raise Conflict("Download this file to open it")
    else:
        data = read_document(SimpleNamespace(size_bytes=note.attachment_size or 0, r2_key=note.attachment_key))
    if download:
        audit.record(db, actor_id=user.id, action="resource.downloaded", entity_type="resource_note", entity_id=note.id)
        db.commit()
    name = "".join(c for c in note.attachment_name or "" if c.isascii() and (c.isalnum() or c in " ._-")) or "resource"
    return Response(data, media_type=note.attachment_mime, headers={
        "Content-Disposition": f'{"attachment" if download else "inline"}; filename="{name}"',
        "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff",
    })  # fmt: skip


def file_url(db, user, note_id, audience=None):
    from app.core.config import get_settings
    from app.models.enums import ADMIN_ROLES, UserRole
    from app.security.signing import _r2_client, r2_configured

    if audience == "client" and user.role not in {UserRole.CLIENT, UserRole.SUPER_ADMIN}:
        raise Forbidden("Client access required")
    note = db.get(ResourceNote, note_id)
    if note is None or (audience and (not note.is_published or note.audience != audience)):
        raise NotFound("Resource not found")
    if audience is None and user.role not in ADMIN_ROLES:
        raise Forbidden("Administrator access required")
    if not note.attachment_key or note.attachment_status != "clean":
        raise NotFound("No verified attachment is available")
    if note.attachment_key.startswith(BUILTIN):
        area = audience or "admin"
        return {"url": f"/api/v1/{area}/resources/{note.id}/view?download=true"}
    if not r2_configured():
        raise Conflict("Private file storage is not configured", code="STORAGE_NOT_CONFIGURED")
    # The private bucket is never exposed through a public library or a persistent file URL.
    filename = (
        "".join(c for c in note.attachment_name if c.isascii() and (c.isalnum() or c in " ._-")) or "resource"
    )
    settings = get_settings()
    url = _r2_client().generate_presigned_url(
        "get_object",
        Params={
            "Bucket": settings.r2_bucket,
            "Key": note.attachment_key,
            "ResponseContentDisposition": f'attachment; filename="{filename}"',
        },
        ExpiresIn=settings.presigned_url_ttl_seconds,
    )
    audit.record(
        db, actor_id=user.id, action="resource.downloaded", entity_type="resource_note", entity_id=note.id
    )
    db.commit()
    return {"url": url}
