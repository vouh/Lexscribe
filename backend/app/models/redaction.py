"""Derived redacted-copy approval workflow."""

import uuid
from datetime import datetime

from sqlalchemy import DateTime, ForeignKey, String, Text, Uuid
from sqlalchemy.orm import Mapped, mapped_column

from .base import Base, IdMixin, TimestampMixin, enum_column
from .enums import RedactionStatus


class RedactionRequest(IdMixin, TimestampMixin, Base):
    __tablename__ = "redaction_requests"

    order_id: Mapped[uuid.UUID] = mapped_column(Uuid, ForeignKey("orders.id"), index=True)
    status: Mapped[RedactionStatus] = mapped_column(
        enum_column(RedactionStatus), default=RedactionStatus.PENDING_REVIEW
    )
    requested_by: Mapped[uuid.UUID] = mapped_column(Uuid, ForeignKey("users.id"))
    reviewed_by: Mapped[uuid.UUID | None] = mapped_column(Uuid, ForeignKey("users.id"))
    reviewed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    review_notes: Mapped[str | None] = mapped_column(Text)
    # Snapshot of the derived redacted text after approval/generation.
    redacted_text: Mapped[str | None] = mapped_column(Text)
    source_hash: Mapped[str | None] = mapped_column(String(64))
