"""Owned incidents, decisions and acknowledged shift handovers."""
import uuid
from datetime import datetime

from sqlalchemy import JSON, DateTime, ForeignKey, String, Text, Uuid
from sqlalchemy.orm import Mapped, mapped_column

from .base import Base, IdMixin, TimestampMixin


class OperationalIssue(IdMixin,TimestampMixin,Base):
    __tablename__="operational_issues"
    kind:Mapped[str]=mapped_column(String(30),index=True)
    title:Mapped[str]=mapped_column(String(200))
    description:Mapped[str]=mapped_column(Text)
    raised_by:Mapped[uuid.UUID]=mapped_column(Uuid,ForeignKey("users.id"),index=True)
    owner_id:Mapped[uuid.UUID|None]=mapped_column(Uuid,ForeignKey("users.id"))
    severity:Mapped[str]=mapped_column(String(12),default="normal")
    status:Mapped[str]=mapped_column(String(20),default="open")
    outcome:Mapped[str|None]=mapped_column(String(20))
    decision:Mapped[str|None]=mapped_column(Text)
    decided_by:Mapped[uuid.UUID|None]=mapped_column(Uuid,ForeignKey("users.id"))
    order_id:Mapped[uuid.UUID|None]=mapped_column(Uuid,ForeignKey("orders.id"))
    attempt_id:Mapped[uuid.UUID|None]=mapped_column(Uuid,ForeignKey("assessment_attempts.id"))
    original_snapshot:Mapped[dict]=mapped_column(JSON,default=dict)

class ShiftHandover(IdMixin,TimestampMixin,Base):
    __tablename__="shift_handovers"
    sender_id:Mapped[uuid.UUID]=mapped_column(Uuid,ForeignKey("users.id"))
    recipient_id:Mapped[uuid.UUID]=mapped_column(Uuid,ForeignKey("users.id"),index=True)
    open_work:Mapped[list]=mapped_column(JSON)
    risks:Mapped[str]=mapped_column(Text)
    acknowledged_at:Mapped[datetime|None]=mapped_column(DateTime(timezone=True))
