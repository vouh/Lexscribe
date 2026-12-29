"""Working months: the periods the business tracks its work and money by. Admins choose the dates."""

import uuid
from datetime import date

from sqlalchemy import Date, ForeignKey, String, Uuid
from sqlalchemy.orm import Mapped, mapped_column

from .base import Base, IdMixin, TimestampMixin


class WorkingMonth(IdMixin, TimestampMixin, Base):
    __tablename__ = "working_months"

    name: Mapped[str] = mapped_column(String(60))
    start_date: Mapped[date] = mapped_column(Date, unique=True)
    end_date: Mapped[date] = mapped_column(Date)  # The last day, included.
    updated_by: Mapped[uuid.UUID | None] = mapped_column(Uuid, ForeignKey("users.id", ondelete="SET NULL"))
