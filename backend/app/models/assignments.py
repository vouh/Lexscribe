"""G · Assignment and QA."""

import uuid
from datetime import datetime
from decimal import Decimal

from sqlalchemy import JSON, Boolean, DateTime, ForeignKey, Integer, Numeric, String, Text, Uuid
from sqlalchemy.orm import Mapped, mapped_column, relationship

from .base import Base, IdMixin, TimestampMixin, enum_column
from .enums import AssignmentRole, AssignmentStatus, QaOutcome
from .identity import User
from .orders import Order


class Assignment(IdMixin, TimestampMixin, Base):
    __tablename__ = "assignments"

    order_id: Mapped[uuid.UUID] = mapped_column(Uuid, ForeignKey("orders.id"), index=True)
    worker_id: Mapped[uuid.UUID | None] = mapped_column(Uuid, ForeignKey("users.id"), index=True, nullable=True)
    role: Mapped[AssignmentRole] = mapped_column(enum_column(AssignmentRole))
    status: Mapped[AssignmentStatus] = mapped_column(
        enum_column(AssignmentStatus), default=AssignmentStatus.OFFERED
    )
    due_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    accepted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    submitted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    completed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    # G2 · worker declaration that the full recording was played and checked.
    verification_declared: Mapped[bool] = mapped_column(Boolean, default=False)
    decline_reason: Mapped[str | None] = mapped_column(Text)
    estimated_pay: Mapped[Decimal] = mapped_column(Numeric(12, 2), default=0)
    pay_currency: Mapped[str] = mapped_column(String(3), default="USD")

    order: Mapped[Order] = relationship()
    worker: Mapped[User | None] = relationship()


class QaReview(IdMixin, TimestampMixin, Base):
    __tablename__ = "qa_reviews"

    assignment_id: Mapped[uuid.UUID] = mapped_column(Uuid, ForeignKey("assignments.id"), index=True)
    reviewer_id: Mapped[uuid.UUID] = mapped_column(Uuid, ForeignKey("users.id"))
    rubric_version: Mapped[str] = mapped_column(String(20))
    # 0-100 subscores (ops plan §06). Null = not scored, never an assumed zero.
    accuracy: Mapped[float | None] = mapped_column(Numeric(5, 2))
    formatting: Mapped[float | None] = mapped_column(Numeric(5, 2))
    verification: Mapped[float | None] = mapped_column(Numeric(5, 2))
    first_pass: Mapped[float | None] = mapped_column(Numeric(5, 2))
    score: Mapped[float | None] = mapped_column(Numeric(5, 2))
    outcome: Mapped[QaOutcome] = mapped_column(enum_column(QaOutcome))
    # {"category": count}, e.g. {"terminology": 2, "speaker_id": 1}
    error_categories: Mapped[dict[str, int]] = mapped_column(JSON, default=dict)
    critical_errors: Mapped[int] = mapped_column(Integer, default=0)
    notes: Mapped[str | None] = mapped_column(Text)
    source_hash: Mapped[str | None] = mapped_column(String(64))

    assignment: Mapped[Assignment] = relationship()
