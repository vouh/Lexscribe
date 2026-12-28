"""The signed-in person's own notifications and account details (every role)."""

import uuid
from datetime import UTC, datetime
from typing import Literal

from fastapi import APIRouter, Query
from pydantic import BaseModel, Field
from sqlalchemy import func, select, update

from app import audit
from app.core.errors import Conflict, NotFound
from app.models import Notification
from app.repositories import users as users_repo
from app.schemas.deletion import DeleteIds
from app.security.rbac import CurrentUser, DbSession
from app.services import notify

router = APIRouter(prefix="/account", tags=["account"])
Audience = Literal["admin", "client", "worker"]


def _inbox(user, audience: Audience | None):
    mine = (Notification.user_id == user.id) & Notification.deleted_at.is_(None)
    return mine & notify.for_dashboard(audience) if audience else mine


class AccountIn(BaseModel):
    full_name: str = Field(min_length=2, max_length=200)
    username: str = Field(min_length=2, max_length=64, pattern=r"^[A-Za-z][A-Za-z0-9._-]{1,63}$")


@router.get("/notifications")
def notifications(user: CurrentUser, db: DbSession, limit: int = Query(default=20, ge=1, le=100),
                  offset: int = Query(default=0, ge=0), audience: Audience | None = None) -> dict:
    mine = _inbox(user, audience)
    rows = db.scalars(
        select(Notification).where(mine).order_by(Notification.created_at.desc(), Notification.id.desc())
        .offset(offset).limit(limit + 1)
    ).all()
    unread = db.scalar(select(func.count()).select_from(Notification).where(mine, Notification.read_at.is_(None)))
    return {
        "unread": unread or 0,
        "has_more": len(rows) > limit,
        "items": [
            {
                "id": str(n.id),
                "kind": n.kind,
                "title": n.title,
                "body": n.body,
                "href": n.href,
                "created_at": n.created_at,
                "read": n.read_at is not None,
            }
            for n in rows[:limit]
        ],
    }


@router.post("/notifications/read-all")
def read_all(user: CurrentUser, db: DbSession, audience: Audience | None = None) -> dict:
    db.execute(
        update(Notification)
        .where(_inbox(user, audience), Notification.read_at.is_(None))
        .values(read_at=datetime.now(UTC))
        .execution_options(synchronize_session=False)
    )
    db.commit()
    return {"ok": True}


@router.post("/notifications/{notification_id}/read")
def read_one(notification_id: uuid.UUID, user: CurrentUser, db: DbSession) -> dict:
    row = db.get(Notification, notification_id)
    if row is None or row.user_id != user.id or row.deleted_at is not None:
        raise NotFound("Notification not found")
    row.read_at = row.read_at or datetime.now(UTC)
    db.commit()
    return {"ok": True}


@router.post("/notifications/delete")
def delete_notifications(body: DeleteIds, user: CurrentUser, db: DbSession):
    ids = set(body.ids)
    rows = db.scalars(select(Notification).where(Notification.id.in_(ids), Notification.user_id == user.id).with_for_update()).all()
    if len(rows) != len(ids):
        raise NotFound("Notification not found")
    for row in rows:
        row.deleted_at = row.deleted_at or datetime.now(UTC)
    audit.record(db, actor_id=user.id, action="notifications.deleted", entity_type="user", entity_id=user.id,
                 meta={"ids": [str(item) for item in ids]})
    db.commit()
    return {"deleted": len(rows)}


@router.delete("/notifications/{notification_id}")
def delete_notification(notification_id: uuid.UUID, user: CurrentUser, db: DbSession):
    return delete_notifications(DeleteIds(ids=[notification_id]), user, db)


def _account(user) -> dict:
    return {
        "email": user.email,
        "full_name": user.full_name,
        "username": user.username,
        "role": user.role.value,
        "created_at": user.created_at,
    }


@router.get("/profile")
def profile(user: CurrentUser) -> dict:
    return _account(user)


@router.patch("/profile")
def update_profile(body: AccountIn, user: CurrentUser, db: DbSession) -> dict:
    username = body.username.strip()
    holder = users_repo.by_username(db, username)
    if holder is not None and holder.id != user.id:
        raise Conflict("That username is already taken", code="USERNAME_TAKEN")
    user.full_name, user.username = body.full_name.strip(), username
    users_repo.flush_account(db)
    audit.record(db, actor_id=user.id, action="account.updated", entity_type="user", entity_id=user.id)
    db.commit()
    return _account(user)
