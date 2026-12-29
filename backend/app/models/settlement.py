"""Approved calendar-month settlements and their frozen expert allocations."""

import uuid
from datetime import datetime
from decimal import Decimal

from sqlalchemy import JSON, DateTime, ForeignKey, Numeric, String, UniqueConstraint, Uuid
from sqlalchemy.orm import Mapped, mapped_column

from .base import Base, IdMixin, TimestampMixin


class SettlementBatch(IdMixin, TimestampMixin, Base):
    __tablename__ = "settlement_batches"
    month: Mapped[str] = mapped_column(String(7), unique=True)
    status: Mapped[str] = mapped_column(String(12), default="draft")
    closed_by: Mapped[uuid.UUID | None] = mapped_column(Uuid, ForeignKey("users.id"))
    closed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    approved_by: Mapped[uuid.UUID | None] = mapped_column(Uuid, ForeignKey("users.id"))
    approved_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    paid_by: Mapped[uuid.UUID | None] = mapped_column(Uuid, ForeignKey("users.id"))
    paid_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    transfer_reference: Mapped[str | None] = mapped_column(String(200))
    rates: Mapped[list] = mapped_column(JSON, default=list)
    snapshot_history: Mapped[list] = mapped_column(JSON, default=list)


class SettlementLine(IdMixin, TimestampMixin, Base):
    __tablename__ = "settlement_lines"
    __table_args__ = (UniqueConstraint("batch_id", "worker_id", "currency", name="uq_settlement_worker_currency"),)
    batch_id: Mapped[uuid.UUID] = mapped_column(Uuid, ForeignKey("settlement_batches.id"), index=True)
    worker_id: Mapped[uuid.UUID] = mapped_column(Uuid, ForeignKey("users.id"), index=True)
    currency: Mapped[str] = mapped_column(String(3))
    payout_currency: Mapped[str] = mapped_column(String(3))
    ready: Mapped[Decimal] = mapped_column(Numeric(14, 2))
    balance: Mapped[Decimal] = mapped_column(Numeric(14, 2))
    held: Mapped[Decimal] = mapped_column(Numeric(14, 2))
    disputed: Mapped[Decimal] = mapped_column(Numeric(14, 2))
    adjustments: Mapped[Decimal] = mapped_column(Numeric(14, 2))
    original_amount: Mapped[Decimal] = mapped_column(Numeric(14, 2))
    rate: Mapped[Decimal | None] = mapped_column(Numeric(18, 8))
    rate_source: Mapped[str | None] = mapped_column(String(200))
    fee: Mapped[Decimal] = mapped_column(Numeric(14, 2), default=0)
    payout_amount: Mapped[Decimal | None] = mapped_column(Numeric(14, 2))
    allocations: Mapped[list] = mapped_column(JSON, default=list)
    payout_id: Mapped[uuid.UUID | None] = mapped_column(Uuid, ForeignKey("wallet_transactions.id"))
