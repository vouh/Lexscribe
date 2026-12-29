"""B · Orders & Intake (the fields the worker side reads) and D · media files."""

import uuid

from sqlalchemy import JSON, BigInteger, Boolean, ForeignKey, Integer, String, Uuid
from sqlalchemy.orm import Mapped, mapped_column, relationship

from .base import Base, IdMixin, TimestampMixin, enum_column
from .enums import (
    CaseType,
    ClearanceLevel,
    DeliveryTier,
    MediaKind,
    OrderStatus,
    ScanStatus,
    TranscriptType,
    VerbatimMode,
)


class Order(IdMixin, TimestampMixin, Base):
    __tablename__ = "orders"

    reference: Mapped[str] = mapped_column(String(30), unique=True)  # e.g. LS-2026-1047
    client_id: Mapped[uuid.UUID] = mapped_column(Uuid, ForeignKey("users.id"))
    lead_id: Mapped[uuid.UUID | None] = mapped_column(Uuid, ForeignKey("leads.id"), index=True)
    matter_name: Mapped[str | None] = mapped_column(String(300))
    transcript_type: Mapped[TranscriptType] = mapped_column(enum_column(TranscriptType))
    case_type: Mapped[CaseType] = mapped_column(enum_column(CaseType))
    certification_required: Mapped[bool] = mapped_column(Boolean, default=False)
    delivery_tier: Mapped[DeliveryTier] = mapped_column(enum_column(DeliveryTier))
    verbatim_mode: Mapped[VerbatimMode] = mapped_column(enum_column(VerbatimMode), default=VerbatimMode.TRUE)
    timestamps_required: Mapped[bool] = mapped_column(Boolean, default=False)
    proceeding_type: Mapped[str | None] = mapped_column(String(40))
    template_version: Mapped[int] = mapped_column(Integer, default=1, server_default="1")
    timestamp_mode: Mapped[str | None] = mapped_column(String(20))
    timestamp_interval_seconds: Mapped[int] = mapped_column(Integer, default=60, server_default="60")
    # Restricted mapping, never included in worker order summaries.
    protected_identities: Mapped[dict | None] = mapped_column(JSON)
    protect_identities: Mapped[bool] = mapped_column(Boolean, default=False, server_default="false")
    template_options: Mapped[dict | None] = mapped_column(JSON)
    redaction_categories: Mapped[list | None] = mapped_column(JSON)
    redaction_policy_approved: Mapped[bool] = mapped_column(Boolean, default=False, server_default="false")
    redacted_copy_required: Mapped[bool] = mapped_column(Boolean, default=False)
    required_clearance: Mapped[ClearanceLevel] = mapped_column(
        enum_column(ClearanceLevel), default=ClearanceLevel.STANDARD
    )
    # Per-order AI consent. AI OFF means no AI call of any kind (ops plan §04).
    ai_authorized: Mapped[bool] = mapped_column(Boolean, default=False)
    # Set only after client authorisation + passed provider review; otherwise self-hosted models only.
    external_ai_authorized: Mapped[bool] = mapped_column(Boolean, default=False)
    consent_version: Mapped[str | None] = mapped_column(String(20))
    status: Mapped[OrderStatus] = mapped_column(enum_column(OrderStatus), default=OrderStatus.ORDER_RECEIVED)
    # Stage an admin picked, and the status and payment it was picked for (services/stages.py).
    stage_override: Mapped[str | None] = mapped_column(String(20))
    stage_override_for: Mapped[str | None] = mapped_column(String(80))
    # auto: once it is paid. on: also before it is paid. off: hidden from the client (services/stages.py).
    client_download: Mapped[str] = mapped_column(String(10), default="auto", server_default="auto")
    accepted_quote_id: Mapped[uuid.UUID | None] = mapped_column(Uuid)
    commercial_gate_required: Mapped[bool] = mapped_column(Boolean, default=True, server_default="true")
    # Admin-configurable AI re-run budget for this order (worker dashboard decision 17).
    max_ai_runs: Mapped[int] = mapped_column(Integer, default=3)
    ai_runs_used: Mapped[int] = mapped_column(Integer, default=0)

    media_files: Mapped[list["MediaFile"]] = relationship(back_populates="order")


class MediaFile(IdMixin, TimestampMixin, Base):
    __tablename__ = "media_files"

    order_id: Mapped[uuid.UUID] = mapped_column(Uuid, ForeignKey("orders.id"), index=True)
    r2_key: Mapped[str] = mapped_column(String(500))
    kind: Mapped[MediaKind] = mapped_column(enum_column(MediaKind))
    mime_type: Mapped[str] = mapped_column(String(100))
    size_bytes: Mapped[int] = mapped_column(BigInteger)
    duration_seconds: Mapped[int | None] = mapped_column(Integer)
    checksum: Mapped[str] = mapped_column(String(128))
    scan_status: Mapped[ScanStatus] = mapped_column(enum_column(ScanStatus), default=ScanStatus.PENDING)
    version: Mapped[int] = mapped_column(Integer, default=1)

    order: Mapped[Order] = relationship(back_populates="media_files")
