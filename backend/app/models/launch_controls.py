"""Retention preview, legal holds and immutable audit archive checkpoints."""
import uuid

from sqlalchemy import JSON, Boolean, ForeignKey, Integer, String, Text, Uuid
from sqlalchemy.orm import Mapped, mapped_column

from .base import Base, IdMixin, TimestampMixin


class RetentionRule(IdMixin,TimestampMixin,Base):
    __tablename__='retention_rules'
    data_type:Mapped[str]=mapped_column(String(20))
    days:Mapped[int]=mapped_column(Integer)
    client_id:Mapped[uuid.UUID|None]=mapped_column(Uuid,ForeignKey('users.id'))
    enabled:Mapped[bool]=mapped_column(Boolean,default=True)
    created_by:Mapped[uuid.UUID]=mapped_column(Uuid,ForeignKey('users.id'))

class LegalHold(IdMixin,TimestampMixin,Base):
    __tablename__='legal_holds'
    order_id:Mapped[uuid.UUID|None]=mapped_column(Uuid,ForeignKey('orders.id'))
    client_id:Mapped[uuid.UUID|None]=mapped_column(Uuid,ForeignKey('users.id'))
    reason:Mapped[str]=mapped_column(Text)
    active:Mapped[bool]=mapped_column(Boolean,default=True)
    created_by:Mapped[uuid.UUID]=mapped_column(Uuid,ForeignKey('users.id'))

class RetentionRun(IdMixin,TimestampMixin,Base):
    __tablename__='retention_runs'
    mode:Mapped[str]=mapped_column(String(10),default='preview')
    candidates:Mapped[list]=mapped_column(JSON)
    deleted:Mapped[list]=mapped_column(JSON,default=list)

class AuditArchive(IdMixin,TimestampMixin,Base):
    __tablename__='audit_archives'
    object_key:Mapped[str]=mapped_column(String(500),unique=True)
    previous_hash:Mapped[str]=mapped_column(String(64))
    content_hash:Mapped[str]=mapped_column(String(64),unique=True)
    record_count:Mapped[int]=mapped_column(Integer)

class AuditArchiveItem(Base):
    __tablename__='audit_archive_items'
    audit_id:Mapped[uuid.UUID]=mapped_column(Uuid,ForeignKey('audit_log.id'),primary_key=True)
    archive_id:Mapped[uuid.UUID]=mapped_column(Uuid,ForeignKey('audit_archives.id'))
