"""Resource notes library — workers read published notes; admins add/edit (Dev 2)."""

from __future__ import annotations

import uuid

from sqlalchemy import select
from sqlalchemy.orm import Session

from app import audit
from app.core.errors import NotFound
from app.models import User
from app.models.resources import ResourceNote
from app.schemas.resources import ResourceNoteIn, ResourceNoteOut, ResourceNotePatch


def _out(n: ResourceNote) -> ResourceNoteOut:
    return ResourceNoteOut.model_validate(n)


def list_published(db: Session) -> list[ResourceNoteOut]:
    rows = db.scalars(
        select(ResourceNote)
        .where(ResourceNote.is_published.is_(True))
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
