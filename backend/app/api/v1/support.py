"""Private member/admin conversations. Email recipients are never exposed to members."""

import uuid
from datetime import UTC
from typing import Literal

from fastapi import APIRouter, HTTPException, Query
from pydantic import BaseModel, Field, field_validator
from sqlalchemy import and_, func, or_, select
from sqlalchemy.exc import IntegrityError

from app import audit
from app.core.adapters.email import is_valid_email
from app.core.config import get_settings
from app.core.errors import Conflict, NotFound
from app.models import OperationalSetting, User
from app.models.enums import ADMIN_ROLES, WORKER_ROLES, UserRole, UserStatus
from app.models.support import EmailOutbox, SupportMessage, SupportThread
from app.schemas.deletion import DeleteIds
from app.security.rbac import CurrentAdmin, CurrentUser, DbSession, require_permission
from app.services import access, email_outbox, notify
from app.services.chat_visibility import hide, visible

router = APIRouter(tags=["support"])
EMAIL_SETTING = "notification_forwarding_emails"
MEMBER_ROLES = WORKER_ROLES | {UserRole.CLIENT}


class OpenIn(BaseModel):
    user_id: uuid.UUID | None = None
    audience: Literal["client", "worker"] | None = None


class MessageIn(BaseModel):
    body: str = Field(min_length=1, max_length=5000)
    request_id: uuid.UUID

    @field_validator("body")
    @classmethod
    def clean(cls, value):
        value = value.strip()
        if not value:
            raise ValueError("Enter a message")
        return value


class ReadIn(BaseModel):
    message_id: uuid.UUID


class EmailsIn(BaseModel):
    emails: list[str] = Field(max_length=20)

    @field_validator("emails")
    @classmethod
    def validate_emails(cls, values):
        emails = list(dict.fromkeys(value.strip().lower() for value in values))
        if any(len(email) > 254 or not is_valid_email(email) for email in emails):
            raise ValueError("Enter valid email addresses")
        return emails


def forwarding_emails(db):
    setting = db.get(OperationalSetting, EMAIL_SETTING)
    return list(setting.value) if setting else []


def member_audience(user, requested=None):
    if user.role == UserRole.CLIENT:
        native = "client"
    elif user.role in WORKER_ROLES:
        native = "worker"
    elif user.role in ADMIN_ROLES:
        if not user.mfa_enabled:
            raise HTTPException(403, "Enable multi-factor authentication to continue")
        if requested not in ("client", "worker"):
            raise HTTPException(422, "Choose the client or expert support view")
        return requested
    else:
        raise HTTPException(403, "Support access only")
    if requested is not None and requested != native:
        raise HTTPException(403, "This support view does not belong to your account")
    return native


def scoped(db, user, thread_id, *, lock=False, admin=False, audience=None):
    query = select(SupportThread).where(SupportThread.id == thread_id)
    if not admin:
        query = query.where(SupportThread.user_id == user.id,
                            SupportThread.audience == member_audience(user, audience))
    elif user.role not in ADMIN_ROLES or not user.mfa_enabled:
        raise HTTPException(403, "Admin access only")
    if lock:
        query = query.with_for_update()
    thread = db.scalar(query)
    if thread is None:
        raise NotFound("Conversation not found")
    return thread


def message_out(message):
    return {"id": str(message.id), "body": message.body, "created_at": message.created_at,
            "from_support": message.from_support}


def thread_out(db, thread, *, admin=False, viewer=None):
    owner = db.get(User, thread.user_id)
    visibility = visible(viewer.id if viewer else owner.id, "admin" if admin else thread.audience)
    last = db.scalar(select(SupportMessage).where(SupportMessage.thread_id == thread.id)
                     .where(visibility)
                     .order_by(SupportMessage.created_at.desc(), SupportMessage.id.desc()).limit(1))
    conditions = [SupportMessage.thread_id == thread.id, visibility,
                  SupportMessage.from_support.is_(False) if admin else SupportMessage.from_support.is_(True)]
    read_at = thread.admin_read_at if admin else thread.user_read_at
    if read_at:
        conditions.append(SupportMessage.created_at > read_at)
    unread = db.scalar(select(func.count()).select_from(SupportMessage).where(*conditions))
    role = owner.role.value if thread.audience == "worker" and owner.role in WORKER_ROLES else thread.audience
    result = {"id": str(thread.id), "name": owner.full_name, "role": role, "audience": thread.audience,
              "last_message": last.body[:140] if last else None, "last_message_at": last.created_at if last else None,
              "unread": unread or 0}
    if admin:
        result.update(user_id=str(owner.id), email=owner.email)
    return result


@router.get("/admin/notification-settings", dependencies=[require_permission("settings.view")])
def notification_settings(_: CurrentAdmin, db: DbSession):
    pending = db.scalar(select(func.count()).select_from(EmailOutbox).where(EmailOutbox.sent_at.is_(None)))
    return {"emails": forwarding_emails(db), "email_configured": bool(get_settings().resend_api_key),
            "pending_emails": pending or 0}


@router.put("/admin/notification-settings", dependencies=[require_permission("settings.edit")])
def save_notification_settings(body: EmailsIn, admin: CurrentAdmin, db: DbSession):
    row = db.get(OperationalSetting, EMAIL_SETTING)
    if row is None:
        db.add(OperationalSetting(key=EMAIL_SETTING, value=body.emails, updated_by=admin.id))
    else:
        row.value, row.updated_by = body.emails, admin.id
    audit.record(db, actor_id=admin.id, action="notification.recipients_updated",
                 entity_type="operational_setting", entity_id=EMAIL_SETTING, meta={"count": len(body.emails)})
    db.commit()
    return notification_settings(admin, db)


@router.get("/admin/support", dependencies=[require_permission("support.view")])
def inbox(admin: CurrentAdmin, db: DbSession, q: str = Query(default="", max_length=200),
          offset: int = Query(default=0, ge=0), limit: int = Query(default=100, ge=1, le=200)):
    query = select(SupportThread).join(User, User.id == SupportThread.user_id).where(SupportThread.audience != "legacy")
    # Opening the support page creates an empty conversation. It is listed once it has a message this admin has not deleted.
    visible_message = select(SupportMessage.id).where(SupportMessage.thread_id == SupportThread.id, visible(admin.id, "admin")).exists()
    query = query.where(visible_message)
    if q.strip():
        term = f"%{q.strip()}%"
        query = query.where(or_(User.full_name.ilike(term), User.email.ilike(term)))
    rows = db.scalars(query.order_by(SupportThread.last_message_at.desc().nullslast(), SupportThread.id)
                      .offset(offset).limit(limit + 1)).all()
    return {"items": [thread_out(db, row, admin=True, viewer=admin) for row in rows[:limit]], "has_more": len(rows) > limit}


@router.post("/support/threads")
def open_thread(body: OpenIn, user: CurrentUser, db: DbSession):
    staff = user.role in ADMIN_ROLES and body.user_id is not None and body.user_id != user.id
    if staff:
        if not user.mfa_enabled:
            raise HTTPException(403, "Enable multi-factor authentication to continue")
        if not access.can(db, user, "support.edit"):
            raise HTTPException(403, "Your role does not include support chats")
        owner = db.get(User, body.user_id)
        if owner is None or owner.role not in MEMBER_ROLES or owner.status != UserStatus.ACTIVE:
            raise NotFound("Client or expert not found")
    else:
        if body.user_id and body.user_id != user.id:
            raise HTTPException(403, "You can only open your own support conversation")
        owner = user
    audience = member_audience(owner, body.audience)
    thread = db.scalar(select(SupportThread).where(SupportThread.user_id == owner.id, SupportThread.audience == audience))
    if thread is None:
        thread = SupportThread(user_id=owner.id, audience=audience)
        db.add(thread)
        try:
            db.commit()
        except IntegrityError:
            db.rollback()
            thread = db.scalar(select(SupportThread).where(SupportThread.user_id == owner.id, SupportThread.audience == audience))
            if thread is None:
                raise
    return thread_out(db, thread, admin=staff, viewer=user)


@router.get("/support/threads")
def own_thread(user: CurrentUser, db: DbSession, audience: str | None = None):
    selected = member_audience(user, audience)
    thread = db.scalar(select(SupportThread).where(SupportThread.user_id == user.id, SupportThread.audience == selected))
    return thread_out(db, thread, viewer=user) if thread else None


def get_conversation(thread_id, user, db, before, limit, *, admin=False, audience=None):
    thread = scoped(db, user, thread_id, admin=admin, audience=audience)
    query = select(SupportMessage).where(SupportMessage.thread_id == thread.id, visible(user.id, "admin" if admin else thread.audience))
    if before:
        cursor = db.get(SupportMessage, before)
        if cursor is None or cursor.thread_id != thread.id:
            raise NotFound("Message not found")
        query = query.where(or_(SupportMessage.created_at < cursor.created_at,
                            and_(SupportMessage.created_at == cursor.created_at, SupportMessage.id < cursor.id)))
    messages = db.scalars(query.order_by(SupportMessage.created_at.desc(), SupportMessage.id.desc()).limit(limit + 1)).all()
    return {"thread": thread_out(db, thread, admin=admin, viewer=user),
            "messages": [message_out(message) for message in reversed(messages[:limit])],
            "has_more": len(messages) > limit}


@router.get("/support/threads/{thread_id}")
def conversation(thread_id: uuid.UUID, user: CurrentUser, db: DbSession,
                 before: uuid.UUID | None = None, limit: int = Query(default=100, ge=1, le=100),
                 audience: Literal["client", "worker"] | None = None):
    return get_conversation(thread_id, user, db, before, limit, audience=audience)


@router.get("/admin/support/{thread_id}", dependencies=[require_permission("support.view")])
def admin_conversation(thread_id: uuid.UUID, user: CurrentAdmin, db: DbSession,
                       before: uuid.UUID | None = None, limit: int = Query(default=100, ge=1, le=100)):
    return get_conversation(thread_id, user, db, before, limit, admin=True)


def post_message(thread_id, body, user, db, *, admin=False, audience=None):
    thread = scoped(db, user, thread_id, lock=True, admin=admin, audience=audience)
    if thread.audience == "legacy":
        raise Conflict("Previous preview history is read-only. Reply in the current client or expert conversation.")
    previous = db.scalar(select(SupportMessage).where(SupportMessage.request_id == str(body.request_id)))
    if previous:
        if previous.thread_id != thread.id or previous.sender_id != user.id or previous.body != body.body or previous.from_support != admin:
            raise Conflict("Message request already used")
        return message_out(previous)
    message = SupportMessage(thread_id=thread.id, sender_id=user.id, from_support=admin, body=body.body, request_id=str(body.request_id))
    db.add(message)
    try:
        db.flush()
    except IntegrityError:
        db.rollback()
        raise Conflict("Message is already being sent. Reload the conversation.")
    thread.last_message_at = message.created_at
    from_admin = admin
    owner = db.get(User, thread.user_id)
    member_href = "/worker/support" if thread.audience == "worker" else "/client/support"
    admin_href = f"/admin/support?conversation={thread.id}"
    if from_admin:
        notify.send(db, [owner], "support_reply", href=member_href, forward=False)
        email_outbox.enqueue(db, to=owner.email, name=owner.full_name, title="Your support reply",
                             body=message.body, href=member_href, kind="support_reply")
    else:
        notify.send(db, notify.admins(db, "support_message"), "support_message", href=admin_href, actor_id=user.id, forward=False)
    # A copy of either side's message goes to each configured support email, once per address.
    for email in forwarding_emails(db):
        if from_admin and email == owner.email.lower():
            continue
        email_outbox.enqueue(db, to=email, title="Support reply sent" if from_admin else "New support message",
                             body=f"{owner.full_name} ({thread.audience})\n\n{message.body}",
                             href=admin_href, kind="support_message")
    audit.record(db, actor_id=user.id, action="support.message_sent", entity_type="support_thread",
                 entity_id=thread.id, meta={"message_id": str(message.id), "from_support": from_admin})
    db.commit()
    return message_out(message)


@router.post("/support/threads/{thread_id}/messages")
def send_message(thread_id: uuid.UUID, body: MessageIn, user: CurrentUser, db: DbSession,
                 audience: Literal["client", "worker"] | None = None):
    return post_message(thread_id, body, user, db, audience=audience)


@router.post("/admin/support/{thread_id}/messages", dependencies=[require_permission("support.edit")])
def admin_send_message(thread_id: uuid.UUID, body: MessageIn, user: CurrentAdmin, db: DbSession):
    return post_message(thread_id, body, user, db, admin=True)


def mark_read(thread_id, body, user, db, *, admin=False, audience=None):
    thread = scoped(db, user, thread_id, lock=True, admin=admin, audience=audience)
    message = db.get(SupportMessage, body.message_id)
    if message is None or message.thread_id != thread.id:
        raise NotFound("Message not found")
    field = "admin_read_at" if admin else "user_read_at"
    previous = getattr(thread, field)
    if previous is None or previous.replace(tzinfo=UTC) < message.created_at.replace(tzinfo=UTC):
        setattr(thread, field, message.created_at)
    db.commit()
    return {"ok": True}


@router.post("/support/threads/{thread_id}/read")
def read_messages(thread_id: uuid.UUID, body: ReadIn, user: CurrentUser, db: DbSession,
                  audience: Literal["client", "worker"] | None = None):
    return mark_read(thread_id, body, user, db, audience=audience)


@router.post("/admin/support/{thread_id}/read", dependencies=[require_permission("support.view")])
def admin_read_messages(thread_id: uuid.UUID, body: ReadIn, user: CurrentAdmin, db: DbSession):
    return mark_read(thread_id, body, user, db, admin=True)


def delete_messages(thread_id, body, user, db, *, admin=False, audience=None):
    thread = scoped(db, user, thread_id, lock=True, admin=admin, audience=audience)
    ids = set(body.ids)
    messages = db.scalars(select(SupportMessage).where(SupportMessage.thread_id == thread.id, SupportMessage.id.in_(ids))).all()
    if len(messages) != len(ids):
        raise NotFound("Message not found")
    count = hide(db, messages, user.id, "admin" if admin else thread.audience)
    audit.record(db, actor_id=user.id, action="support.messages_deleted_for_me", entity_type="support_thread",
                 entity_id=thread.id, meta={"count": count, "context": "admin" if admin else thread.audience})
    db.commit()
    return {"deleted": count}


@router.post("/support/threads/{thread_id}/messages/delete")
def member_delete_messages(thread_id: uuid.UUID, body: DeleteIds, user: CurrentUser, db: DbSession,
                           audience: Literal["client", "worker"] | None = None):
    return delete_messages(thread_id, body, user, db, audience=audience)


@router.post("/admin/support/{thread_id}/messages/delete", dependencies=[require_permission("support.delete")])
def admin_delete_messages(thread_id: uuid.UUID, body: DeleteIds, user: CurrentAdmin, db: DbSession):
    return delete_messages(thread_id, body, user, db, admin=True)


def clear_threads(ids, user, db, *, admin=False, audience=None):
    threads = [scoped(db, user, thread_id, lock=True, admin=admin, audience=audience) for thread_id in sorted(set(ids))]
    count = 0
    for thread in threads:
        context = "admin" if admin else thread.audience
        messages = db.scalars(select(SupportMessage).where(SupportMessage.thread_id == thread.id, visible(user.id, context))).all()
        count += hide(db, messages, user.id, context)
        audit.record(db, actor_id=user.id, action="support.conversation_cleared_for_me", entity_type="support_thread",
                     entity_id=thread.id, meta={"context": context})
    db.commit()
    return {"deleted": count}


@router.post("/support/threads/{thread_id}/clear")
def member_clear(thread_id: uuid.UUID, user: CurrentUser, db: DbSession,
                 audience: Literal["client", "worker"] | None = None):
    return clear_threads([thread_id], user, db, audience=audience)


@router.post("/admin/support/clear", dependencies=[require_permission("support.delete")])
def admin_clear(body: DeleteIds, user: CurrentAdmin, db: DbSession):
    return clear_threads(body.ids, user, db, admin=True)
