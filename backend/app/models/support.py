"""Private support conversations and durable outgoing email notifications."""

import uuid
from datetime import datetime

from sqlalchemy import (
    JSON,
    Boolean,
    CheckConstraint,
    DateTime,
    ForeignKey,
    Integer,
    String,
    Text,
    UniqueConstraint,
    Uuid,
)
from sqlalchemy.orm import Mapped, mapped_column

from .base import Base, IdMixin, TimestampMixin


class SupportThread(IdMixin, TimestampMixin, Base):
    __tablename__ = "support_threads"
    __table_args__ = (
        UniqueConstraint("user_id", "audience", name="uq_support_thread_user_audience"),
        CheckConstraint("audience IN ('client', 'worker', 'legacy')", name="ck_support_thread_audience"),
    )

    user_id: Mapped[uuid.UUID] = mapped_column(Uuid, ForeignKey("users.id"))
    audience: Mapped[str] = mapped_column(String(16))
    user_read_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    admin_read_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    last_message_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), index=True)


class SupportMessage(IdMixin, TimestampMixin, Base):
    __tablename__ = "support_messages"

    thread_id: Mapped[uuid.UUID] = mapped_column(Uuid, ForeignKey("support_threads.id"), index=True)
    sender_id: Mapped[uuid.UUID] = mapped_column(Uuid, ForeignKey("users.id"))
    from_support: Mapped[bool] = mapped_column(Boolean, default=False)
    body: Mapped[str] = mapped_column(Text)
    # An idempotency key keeps a lost response/retry from posting the same message twice.
    request_id: Mapped[str] = mapped_column(String(36), unique=True)


class EmailOutbox(IdMixin, TimestampMixin, Base):
    __tablename__ = "email_outbox"

    payload: Mapped[dict] = mapped_column(JSON)
    attempts: Mapped[int] = mapped_column(Integer, default=0)
    next_attempt_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), index=True)
    sent_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    last_error: Mapped[str | None] = mapped_column(String(300))


class SupportMessageHidden(Base):
    """Delete-for-me state, separate for admin and member dashboard views."""

    __tablename__ = "support_message_hidden"
    message_id: Mapped[uuid.UUID] = mapped_column(Uuid, ForeignKey("support_messages.id", ondelete="CASCADE"), primary_key=True)
    user_id: Mapped[uuid.UUID] = mapped_column(Uuid, ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    context: Mapped[str] = mapped_column(String(16), primary_key=True)
