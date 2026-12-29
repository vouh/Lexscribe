"""Public contact form and administrator inbox."""

import re
import threading
import time
import uuid
from collections import defaultdict, deque
from typing import Literal

from fastapi import APIRouter, HTTPException, Query, Request
from pydantic import BaseModel, ConfigDict, Field, field_validator
from sqlalchemy import func, select

from app.models.contact import ContactMessage
from app.schemas.deletion import DeleteIds
from app.security.rbac import CurrentAdmin, DbSession, require_permission

router = APIRouter(tags=["contact"])

_lock = threading.Lock()
_submissions: dict[str, deque[float]] = defaultdict(deque)


class ContactIn(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)

    name: str = Field(min_length=1, max_length=120)
    email: str = Field(min_length=3, max_length=254)
    firm: str = Field(default="", max_length=160)
    topic: Literal["Transcription", "Proofreading", "Existing order", "Confidentiality", "Other"]
    message: str = Field(min_length=10, max_length=5000)
    website: str = Field(default="", max_length=200)

    @field_validator("email")
    @classmethod
    def valid_email(cls, value: str) -> str:
        if not re.fullmatch(r"[^@\s]+@[^@\s]+\.[^@\s]+", value):
            raise ValueError("Enter a valid email address")
        return value


class ContactStatusIn(BaseModel):
    status: Literal["new", "resolved"]


def _limit(request: Request) -> None:
    key = request.client.host if request.client else "unknown"
    now = time.monotonic()
    with _lock:
        for existing in list(_submissions):
            queue = _submissions[existing]
            while queue and now - queue[0] > 600:
                queue.popleft()
            if not queue:
                del _submissions[existing]
        queue = _submissions[key]
        if len(queue) >= 10:
            raise HTTPException(429, "Too many messages. Please try again in a few minutes.")
        queue.append(now)


@router.post("/public/contact", status_code=201)
def create_contact(body: ContactIn, request: Request, db: DbSession) -> dict:
    _limit(request)
    if body.website:
        return {"ok": True}
    message = ContactMessage(
        name=body.name,
        email=body.email,
        firm=body.firm,
        topic=body.topic,
        message=body.message,
        status="new",
    )
    db.add(message)
    from app.services import notify

    notify.send(db, notify.admins(db, "contact_message"), "contact_message", detail=body.topic, href="/admin/contact-messages")
    db.commit()
    return {"ok": True}


@router.get("/admin/contact-messages", dependencies=[require_permission("enquiries.view")])
def list_contacts(
    _: CurrentAdmin,
    db: DbSession,
    offset: int = Query(default=0, ge=0),
    limit: int = Query(default=50, ge=1, le=100),
) -> dict:
    rows = db.scalars(
        select(ContactMessage)
        .order_by(ContactMessage.created_at.desc(), ContactMessage.id)
        .offset(offset)
        .limit(limit)
    ).all()
    total = db.scalar(select(func.count()).select_from(ContactMessage)) or 0
    return {
        "total": total,
        "items": [
            {
                "id": str(row.id),
                "name": row.name,
                "email": row.email,
                "firm": row.firm,
                "topic": row.topic,
                "message": row.message,
                "status": row.status,
                "created_at": row.created_at.isoformat(),
            }
            for row in rows
        ],
    }


@router.patch("/admin/contact-messages/{message_id}", dependencies=[require_permission("enquiries.edit")])
def update_contact(message_id: uuid.UUID, body: ContactStatusIn, _: CurrentAdmin, db: DbSession) -> dict:
    message = db.get(ContactMessage, message_id)
    if message is None:
        raise HTTPException(404, "Message not found")
    message.status = body.status
    db.commit()
    return {"ok": True}


@router.post("/admin/contact-messages/delete", dependencies=[require_permission("enquiries.delete")])
def delete_contacts(body: DeleteIds, admin: CurrentAdmin, db: DbSession):
    from app import audit

    ids = set(body.ids)
    rows = db.scalars(select(ContactMessage).where(ContactMessage.id.in_(ids)).with_for_update()).all()
    if len(rows) != len(ids):
        raise HTTPException(404, "Message not found")
    for row in rows:
        audit.record(db, actor_id=admin.id, action="contact.deleted", entity_type="contact_message", entity_id=row.id, meta={"name": row.name})
        db.delete(row)
    db.commit()
    return {"deleted": len(rows)}


@router.delete("/admin/contact-messages/{message_id}", dependencies=[require_permission("enquiries.delete")])
def delete_contact(message_id: uuid.UUID, admin: CurrentAdmin, db: DbSession):
    return delete_contacts(DeleteIds(ids=[message_id]), admin, db)
