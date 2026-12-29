"""Expert wallets and their movements."""

from __future__ import annotations

import uuid
from datetime import datetime
from decimal import Decimal

from sqlalchemy import DateTime, ForeignKey, Index, Numeric, String, Text, Uuid, func, text
from sqlalchemy.orm import Mapped, mapped_column

from .base import Base, IdMixin, TimestampMixin, enum_column
from .enums import WalletTxType


class Wallet(IdMixin, TimestampMixin, Base):
    __tablename__ = "wallets"

    worker_id: Mapped[uuid.UUID] = mapped_column(Uuid, ForeignKey("users.id"), unique=True, index=True)
    balance: Mapped[Decimal] = mapped_column(Numeric(14, 2), default=Decimal("0.00"))
    currency: Mapped[str] = mapped_column(String(3), default="USD")


class WalletTransaction(IdMixin, Base):
    __tablename__ = "wallet_transactions"
    __table_args__ = (
        # One payroll credit per worker per payroll_record (idempotent push).
        Index(
            "uq_wallet_tx_payroll_record_credit",
            "worker_id",
            "payroll_record_id",
            unique=True,
            postgresql_where=text("tx_type = 'payroll_credit' AND payroll_record_id IS NOT NULL"),
        ),
    )

    wallet_id: Mapped[uuid.UUID] = mapped_column(Uuid, ForeignKey("wallets.id"), index=True)
    worker_id: Mapped[uuid.UUID] = mapped_column(Uuid, ForeignKey("users.id"), index=True)
    tx_type: Mapped[WalletTxType] = mapped_column(enum_column(WalletTxType))
    amount: Mapped[Decimal] = mapped_column(Numeric(14, 2))
    currency: Mapped[str] = mapped_column(String(3))
    source_amount: Mapped[Decimal | None] = mapped_column(Numeric(14, 2))
    source_currency: Mapped[str | None] = mapped_column(String(3))
    payroll_record_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid, ForeignKey("payroll_records.id"), index=True
    )
    note: Mapped[str | None] = mapped_column(Text)
    created_by: Mapped[uuid.UUID | None] = mapped_column(Uuid, ForeignKey("users.id"))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
