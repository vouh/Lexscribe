"""Verified credentials and transcript-bound certificate evidence."""
import uuid
from datetime import date, datetime

from sqlalchemy import JSON, Boolean, Date, DateTime, ForeignKey, String, Text, Uuid
from sqlalchemy.orm import Mapped, mapped_column

from .base import Base, IdMixin, TimestampMixin


class CertifierCredential(IdMixin,TimestampMixin,Base):
    __tablename__="certifier_credentials"
    worker_id:Mapped[uuid.UUID]=mapped_column(Uuid,ForeignKey("users.id"),index=True)
    kind:Mapped[str]=mapped_column(String(30))
    number:Mapped[str]=mapped_column(String(120))
    evidence:Mapped[str]=mapped_column(Text)
    expires_on:Mapped[date]=mapped_column(Date)
    verified:Mapped[bool]=mapped_column(Boolean,default=False)
    verified_by:Mapped[uuid.UUID|None]=mapped_column(Uuid,ForeignKey("users.id"))

class CertificateWording(IdMixin,TimestampMixin,Base):
    __tablename__="certificate_wordings"
    kind:Mapped[str]=mapped_column(String(30),index=True)
    wording:Mapped[str]=mapped_column(Text)
    approved_by:Mapped[uuid.UUID]=mapped_column(Uuid,ForeignKey("users.id"))

class TranscriptCertificate(IdMixin,TimestampMixin,Base):
    __tablename__="transcript_certificates"
    order_id:Mapped[uuid.UUID]=mapped_column(Uuid,ForeignKey("orders.id"),index=True)
    assignment_id:Mapped[uuid.UUID]=mapped_column(Uuid,ForeignKey("assignments.id"))
    signed_by:Mapped[uuid.UUID]=mapped_column(Uuid,ForeignKey("users.id"))
    credential_id:Mapped[uuid.UUID]=mapped_column(Uuid,ForeignKey("certifier_credentials.id"))
    wording_id:Mapped[uuid.UUID]=mapped_column(Uuid,ForeignKey("certificate_wordings.id"))
    source_hash:Mapped[str]=mapped_column(String(64))
    signature:Mapped[str]=mapped_column(String(200))
    snapshot:Mapped[dict]=mapped_column(JSON)
    signed_at:Mapped[datetime]=mapped_column(DateTime(timezone=True))
