"""H · Payroll. Written by the management-only payroll engine; workers only read their own rows."""

import uuid
from datetime import datetime

from sqlalchemy import DateTime, ForeignKey, Numeric, String, Uuid
from sqlalchemy.orm import Mapped, mapped_column, relationship

from .base import Base, IdMixin, TimestampMixin, enum_column
from .enums import AssignmentRole, PayrollStatus
from .orders import Order


class PayrollRecord(IdMixin, TimestampMixin, Base):
    __tablename__ = "payroll_records"

    order_id: Mapped[uuid.UUID] = mapped_column(Uuid, ForeignKey("orders.id"), index=True)
    worker_id: Mapped[uuid.UUID] = mapped_column(Uuid, ForeignKey("users.id"), index=True)
    role: Mapped[AssignmentRole] = mapped_column(enum_column(AssignmentRole))
    currency: Mapped[str] = mapped_column(String(3), default="USD", server_default="USD")
    base_amount: Mapped[float] = mapped_column(Numeric(12, 2))
    surcharge_amount: Mapped[float] = mapped_column(Numeric(12, 2))
    share_pct: Mapped[float] = mapped_column(Numeric(5, 2))
    calculated_amount: Mapped[float] = mapped_column(Numeric(12, 2))
    # 5% of the allocation held for 7 days after delivery (ops plan §10)
    retained_amount: Mapped[float] = mapped_column(Numeric(12, 2), default=0)
    retention_release_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    status: Mapped[PayrollStatus] = mapped_column(enum_column(PayrollStatus), default=PayrollStatus.PENDING)
    paid_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))

    order: Mapped[Order] = relationship()
