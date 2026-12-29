"""G · Assignment and QA."""

import uuid
from datetime import datetime
from decimal import Decimal

from sqlalchemy import (
    JSON,
    Boolean,
    DateTime,
    ForeignKey,
    Integer,
    Numeric,
    String,
    Text,
    UniqueConstraint,
    Uuid,
    true,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from .base import Base, IdMixin, TimestampMixin, enum_column
from .enums import AssignmentRole, AssignmentStatus, QaOutcome
from .identity import User
from .orders import Order


class Assignment(IdMixin, TimestampMixin, Base):
    __tablename__ = "assignments"

    supervised: Mapped[bool] = mapped_column(Boolean, default=False, server_default="false")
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
    return_note: Mapped[str | None] = mapped_column(Text)  # why an admin sent the work back; cleared on resubmission
    estimated_pay: Mapped[Decimal] = mapped_column(Numeric(12, 2), default=0)
    pay_currency: Mapped[str] = mapped_column(String(3), default="USD")
    # Admin switch: an unpublished task is hidden from workers and cannot be opened; saved work is kept.
    published: Mapped[bool] = mapped_column(Boolean, default=True, server_default=true())

    order: Mapped[Order] = relationship()
    worker: Mapped[User | None] = relationship()


class WorkerRating(IdMixin, TimestampMixin, Base):
    """An admin's review of a worker, also used by the admin leaderboard."""

    __tablename__ = "worker_ratings"

    worker_id: Mapped[uuid.UUID] = mapped_column(Uuid, ForeignKey("users.id"), index=True)
    rated_by: Mapped[uuid.UUID] = mapped_column(Uuid, ForeignKey("users.id"))
    stars: Mapped[int] = mapped_column(Integer)  # 1 to 5
    comment: Mapped[str] = mapped_column(Text, default="", server_default="")


class TaskClaim(IdMixin, TimestampMixin, Base):
    """A worker's request for an open task. pending, approved, rejected, or withdrawn (taken back after starting)."""

    __tablename__ = "task_claims"
    __table_args__ = (UniqueConstraint("assignment_id", "worker_id", name="uq_task_claim_worker"),)

    assignment_id: Mapped[uuid.UUID] = mapped_column(Uuid, ForeignKey("assignments.id"), index=True)
    worker_id: Mapped[uuid.UUID] = mapped_column(Uuid, ForeignKey("users.id"), index=True)
    status: Mapped[str] = mapped_column(String(20), default="pending")
    claimed_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))

    worker: Mapped[User] = relationship()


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
