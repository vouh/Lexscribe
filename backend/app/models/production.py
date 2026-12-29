"""Client intake, locked quotes, payment evidence and immutable delivery versions."""

import uuid
from datetime import datetime
from decimal import Decimal

from sqlalchemy import (
    JSON,
    Boolean,
    DateTime,
    ForeignKey,
    Integer,
    LargeBinary,
    Numeric,
    String,
    Text,
    UniqueConstraint,
    Uuid,
)
from sqlalchemy.orm import Mapped, mapped_column

from .base import Base, IdMixin, TimestampMixin
from .billing import next_billing_code


class OrderIntake(IdMixin, TimestampMixin, Base):
    __tablename__ = "order_intakes"
    order_id: Mapped[uuid.UUID] = mapped_column(Uuid, ForeignKey("orders.id"), unique=True)
    details: Mapped[dict] = mapped_column(JSON)


class Quote(IdMixin, TimestampMixin, Base):
    __tablename__ = "quotes"
    billing_code: Mapped[str] = mapped_column(String(6), unique=True, default=next_billing_code)
    order_id: Mapped[uuid.UUID] = mapped_column(Uuid, ForeignKey("orders.id"), index=True)
    amount: Mapped[Decimal] = mapped_column(Numeric(12, 2))
    currency: Mapped[str] = mapped_column(String(3), default="USD")
    breakdown: Mapped[dict] = mapped_column(JSON)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    accepted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    payment_status: Mapped[str] = mapped_column(String(30), default="unpaid")
    checkout_session_id: Mapped[str | None] = mapped_column(String(200), unique=True)
    payment_intent_id: Mapped[str | None] = mapped_column(String(200))
    payment_plan: Mapped[str] = mapped_column(String(20), default="split")  # full = older orders
    balance_session_id: Mapped[str | None] = mapped_column(String(200), unique=True)
    balance_payment_intent_id: Mapped[str | None] = mapped_column(String(200))
    refunded_cents: Mapped[int] = mapped_column(Integer, default=0, server_default="0")
    refunded_from: Mapped[str | None] = mapped_column(String(30))  # payment_status before a full refund


class PaymentEvent(IdMixin, TimestampMixin, Base):
    __tablename__ = "payment_events"
    provider_id: Mapped[str] = mapped_column(String(200), unique=True)
    quote_id: Mapped[uuid.UUID] = mapped_column(Uuid, ForeignKey("quotes.id"))


class StripeEvent(IdMixin, TimestampMixin, Base):
    """What Stripe told us about an invoice. The unique event id stops a resent event from applying twice."""

    __tablename__ = "stripe_events"
    event_id: Mapped[str] = mapped_column(String(200), unique=True)
    type: Mapped[str] = mapped_column(String(80))
    outcome: Mapped[str] = mapped_column(String(20))  # paid, failed, expired, refunded or problem
    quote_id: Mapped[uuid.UUID] = mapped_column(Uuid, ForeignKey("quotes.id"), index=True)
    stage: Mapped[str | None] = mapped_column(String(20))
    amount_cents: Mapped[int] = mapped_column(Integer, default=0)
    currency: Mapped[str] = mapped_column(String(3))
    payment_intent_id: Mapped[str | None] = mapped_column(String(200), index=True)
    reason: Mapped[str | None] = mapped_column(String(300))
    livemode: Mapped[bool] = mapped_column(Boolean, default=False)


class DeliveryVersion(IdMixin, TimestampMixin, Base):
    __tablename__ = "delivery_versions"
    __table_args__ = (UniqueConstraint("order_id", "version", name="uq_delivery_order_version"),)
    order_id: Mapped[uuid.UUID] = mapped_column(Uuid, ForeignKey("orders.id"), index=True)
    version: Mapped[int] = mapped_column(Integer)
    source_hash: Mapped[str] = mapped_column(String(64))
    snapshot: Mapped[dict] = mapped_column(JSON)
    artifacts: Mapped[dict] = mapped_column(JSON)  # checksums, filenames and template metadata
    # Transcripts have both. Document work has whichever the worker finished it in.
    pdf: Mapped[bytes | None] = mapped_column(LargeBinary)
    docx: Mapped[bytes | None] = mapped_column(LargeBinary)
    redacted_pdf: Mapped[bytes | None] = mapped_column(LargeBinary)
    redacted_docx: Mapped[bytes | None] = mapped_column(LargeBinary)
    pushed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))  # hidden from the client until set
    approved_by: Mapped[uuid.UUID] = mapped_column(Uuid, ForeignKey("users.id"))
    emailed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))  # last sent to the client


class WorkFile(IdMixin, TimestampMixin, Base):
    """The finished document a worker uploads. One per format, replaced on each new upload."""

    __tablename__ = "work_files"
    __table_args__ = (UniqueConstraint("order_id", "format", name="uq_work_file_format"),)
    order_id: Mapped[uuid.UUID] = mapped_column(Uuid, ForeignKey("orders.id"), index=True)
    format: Mapped[str] = mapped_column(String(4))  # pdf or docx
    name: Mapped[str] = mapped_column(String(200))
    size_bytes: Mapped[int] = mapped_column(Integer)
    checksum: Mapped[str] = mapped_column(String(64))
    data: Mapped[bytes] = mapped_column(LargeBinary)
    uploaded_by: Mapped[uuid.UUID] = mapped_column(Uuid, ForeignKey("users.id"))


class DeliveryAttachment(IdMixin, TimestampMixin, Base):
    """A file an admin adds to the final copy, such as an exhibit."""

    __tablename__ = "delivery_attachments"
    delivery_id: Mapped[uuid.UUID] = mapped_column(Uuid, ForeignKey("delivery_versions.id"), index=True)
    name: Mapped[str] = mapped_column(String(200))
    size_bytes: Mapped[int] = mapped_column(Integer)
    checksum: Mapped[str] = mapped_column(String(64))
    data: Mapped[bytes] = mapped_column(LargeBinary)
    added_by: Mapped[uuid.UUID] = mapped_column(Uuid, ForeignKey("users.id"))


class DeliveryVolume(IdMixin, TimestampMixin, Base):
    """One separately bound volume of a delivery. Page numbers continue across volumes."""

    __tablename__ = "delivery_volumes"
    __table_args__ = (UniqueConstraint("delivery_id", "number", name="uq_delivery_volume_number"),)
    delivery_id: Mapped[uuid.UUID] = mapped_column(Uuid, ForeignKey("delivery_versions.id"), index=True)
    number: Mapped[int] = mapped_column(Integer)
    first_page: Mapped[int] = mapped_column(Integer)
    last_page: Mapped[int] = mapped_column(Integer)
    pdf: Mapped[bytes] = mapped_column(LargeBinary)
    docx: Mapped[bytes] = mapped_column(LargeBinary)
    redacted_pdf: Mapped[bytes | None] = mapped_column(LargeBinary)
    redacted_docx: Mapped[bytes | None] = mapped_column(LargeBinary)


class RevisionRequest(IdMixin, TimestampMixin, Base):
    __tablename__ = "revision_requests"
    order_id: Mapped[uuid.UUID] = mapped_column(Uuid, ForeignKey("orders.id"), index=True)
    delivery_id: Mapped[uuid.UUID] = mapped_column(Uuid, ForeignKey("delivery_versions.id"))
    requested_by: Mapped[uuid.UUID] = mapped_column(Uuid, ForeignKey("users.id"))
    reason: Mapped[str] = mapped_column(Text)
    status: Mapped[str] = mapped_column(String(20), default="requested")
    decision_notes: Mapped[str | None] = mapped_column(Text)


class FormatReport(IdMixin, TimestampMixin, Base):
    __tablename__ = "format_reports"
    order_id: Mapped[uuid.UUID] = mapped_column(Uuid, ForeignKey("orders.id"), index=True)
    worker_id: Mapped[uuid.UUID] = mapped_column(Uuid, ForeignKey("users.id"))
    result: Mapped[dict] = mapped_column(JSON)
    source_hash: Mapped[str] = mapped_column(String(64))


class InvoiceTemplate(IdMixin, TimestampMixin, Base):
    """An invoice design saved by the team. Each invoice keeps its own copy."""

    __tablename__ = "invoice_templates"

    name: Mapped[str] = mapped_column(String(80))
    design: Mapped[dict] = mapped_column(JSON)
    created_by: Mapped[uuid.UUID | None] = mapped_column(Uuid, ForeignKey("users.id", ondelete="SET NULL"))
