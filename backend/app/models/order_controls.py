"""Reviewed production controls, consent snapshots and separately payable page overruns."""
import uuid
from datetime import datetime
from decimal import Decimal

from sqlalchemy import JSON, Boolean, DateTime, ForeignKey, Integer, Numeric, String, Text, Uuid
from sqlalchemy.orm import Mapped, mapped_column

from .base import Base, IdMixin, TimestampMixin


class OrderControl(TimestampMixin, Base):
    __tablename__="order_controls"
    order_id:Mapped[uuid.UUID]=mapped_column(Uuid,ForeignKey("orders.id"),primary_key=True)
    confirmed_by:Mapped[uuid.UUID|None]=mapped_column(Uuid,ForeignKey("users.id"))
    confirmed_at:Mapped[datetime|None]=mapped_column(DateTime(timezone=True))
    allowed_countries:Mapped[list]=mapped_column(JSON,default=list)
    excluded_experts:Mapped[list]=mapped_column(JSON,default=list)
    page_cap:Mapped[int|None]=mapped_column(Integer)
    extra_page_rate:Mapped[Decimal|None]=mapped_column(Numeric(12,2))
    final_page_count:Mapped[int|None]=mapped_column(Integer)
    delivery_response:Mapped[str|None]=mapped_column(String(20))
    responded_at:Mapped[datetime|None]=mapped_column(DateTime(timezone=True))
    terms_snapshot:Mapped[dict]=mapped_column(JSON,default=dict)

class ProcessingTerms(IdMixin,TimestampMixin,Base):
    __tablename__="processing_terms"
    version:Mapped[str]=mapped_column(String(40),unique=True)
    wording:Mapped[str]=mapped_column(Text)
    countries:Mapped[list]=mapped_column(JSON)
    active:Mapped[bool]=mapped_column(Boolean,default=False)
    approved_by:Mapped[uuid.UUID]=mapped_column(Uuid,ForeignKey("users.id"))

class PageCharge(IdMixin,TimestampMixin,Base):
    __tablename__="page_charges"
    order_id:Mapped[uuid.UUID]=mapped_column(Uuid,ForeignKey("orders.id"),index=True)
    quote_id:Mapped[uuid.UUID]=mapped_column(Uuid,ForeignKey("quotes.id"),unique=True)
    page_count:Mapped[int]=mapped_column(Integer)
    page_cap:Mapped[int]=mapped_column(Integer)
    extra_page_rate:Mapped[Decimal]=mapped_column(Numeric(12,2))
    amount:Mapped[Decimal]=mapped_column(Numeric(12,2))
    currency:Mapped[str]=mapped_column(String(3))
    approved_at:Mapped[datetime|None]=mapped_column(DateTime(timezone=True))
    approved_by:Mapped[uuid.UUID|None]=mapped_column(Uuid,ForeignKey("users.id"))

class MultipartUpload(TimestampMixin,Base):
    __tablename__="multipart_uploads"
    media_id:Mapped[uuid.UUID]=mapped_column(Uuid,ForeignKey("media_files.id"),primary_key=True)
    upload_id:Mapped[str]=mapped_column(String(500))
    part_size:Mapped[int]=mapped_column(Integer)
    completed:Mapped[bool]=mapped_column(Boolean,default=False)
