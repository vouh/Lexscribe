"""Versioned publishing and UTC operational planning."""
import uuid
from datetime import datetime

from sqlalchemy import JSON, DateTime, ForeignKey, Integer, String, Text, Uuid
from sqlalchemy.orm import Mapped, mapped_column

from .base import Base, IdMixin, TimestampMixin


class ContentItem(IdMixin, TimestampMixin, Base):
    __tablename__ = "content_items"
    title: Mapped[str] = mapped_column(String(200))
    body: Mapped[str] = mapped_column(Text)
    channel: Mapped[str] = mapped_column(String(80))
    campaign: Mapped[str | None] = mapped_column(String(100))
    owner_id: Mapped[uuid.UUID] = mapped_column(Uuid, ForeignKey("users.id"))
    status: Mapped[str] = mapped_column(String(24), default="draft")
    version: Mapped[int] = mapped_column(Integer, default=1)
    approved_version: Mapped[int | None] = mapped_column(Integer)
    approved_hash: Mapped[str | None] = mapped_column(String(64))
    approvals: Mapped[list] = mapped_column(JSON, default=list)
    scheduled_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    published_url: Mapped[str | None] = mapped_column(String(1000))

class RotaShift(IdMixin, TimestampMixin, Base):
    __tablename__ = "rota_shifts"
    person_id: Mapped[uuid.UUID] = mapped_column(Uuid, ForeignKey("users.id"), index=True)
    backup_id: Mapped[uuid.UUID | None] = mapped_column(Uuid, ForeignKey("users.id"))
    starts_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), index=True)
    ends_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    planning_timezone: Mapped[str] = mapped_column(String(64), default="America/Chicago")
    pod: Mapped[str] = mapped_column(String(80))
    channel: Mapped[str] = mapped_column(String(80))

class ResearchEntry(IdMixin, TimestampMixin, Base):
    __tablename__ = "research_entries"
    owner_id: Mapped[uuid.UUID] = mapped_column(Uuid, ForeignKey("users.id"), index=True)
    topic: Mapped[str] = mapped_column(String(200))
    source_url: Mapped[str] = mapped_column(String(1000))
    findings: Mapped[str] = mapped_column(Text)
    week: Mapped[str] = mapped_column(String(10), index=True)
