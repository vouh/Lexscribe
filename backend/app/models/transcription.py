"""D · Media & Transcription and E · glossary terms."""

import uuid

from sqlalchemy import Boolean, ForeignKey, Integer, JSON, Numeric, String, Text, UniqueConstraint, Uuid
from sqlalchemy.orm import Mapped, mapped_column

from .base import Base, IdMixin, TimestampMixin, enum_column
from .enums import JobStatus, SegmentReviewStatus


class TranscriptionJob(IdMixin, TimestampMixin, Base):
    __tablename__ = "transcription_jobs"

    order_id: Mapped[uuid.UUID] = mapped_column(Uuid, ForeignKey("orders.id"), index=True)
    media_file_id: Mapped[uuid.UUID] = mapped_column(Uuid, ForeignKey("media_files.id"))
    model_used: Mapped[str] = mapped_column(String(60))
    celery_task_id: Mapped[str | None] = mapped_column(String(200))
    status: Mapped[JobStatus] = mapped_column(enum_column(JobStatus), default=JobStatus.QUEUED)
    error: Mapped[str | None] = mapped_column(Text)
    processing_ms: Mapped[int | None] = mapped_column(Integer)
    # Provider snapshot, retained independently of subsequent worker edits.
    source_result: Mapped[dict | None] = mapped_column(JSON)
    replaced_snapshot: Mapped[dict | None] = mapped_column(JSON)
    ai_correction_rate: Mapped[float | None] = mapped_column(Numeric(5, 4))


class Speaker(IdMixin, TimestampMixin, Base):
    __tablename__ = "speakers"
    __table_args__ = (UniqueConstraint("order_id", "label"),)

    order_id: Mapped[uuid.UUID] = mapped_column(Uuid, ForeignKey("orders.id"), index=True)
    label: Mapped[str] = mapped_column(String(40))  # diarization label, e.g. "A"
    display_name: Mapped[str | None] = mapped_column(String(120))  # e.g. "THE COURT"


class TranscriptSegment(IdMixin, TimestampMixin, Base):
    __tablename__ = "transcript_segments"
    __table_args__ = (UniqueConstraint("order_id", "segment_index"),)

    order_id: Mapped[uuid.UUID] = mapped_column(Uuid, ForeignKey("orders.id"), index=True)
    segment_index: Mapped[int] = mapped_column(Integer)
    start_ms: Mapped[int] = mapped_column(Integer)
    end_ms: Mapped[int] = mapped_column(Integer)
    speaker_id: Mapped[uuid.UUID | None] = mapped_column(Uuid, ForeignKey("speakers.id"))
    text: Mapped[str] = mapped_column(Text, default="")
    segment_type: Mapped[str] = mapped_column(String(20), default="dialogue", server_default="dialogue")
    action_category: Mapped[str | None] = mapped_column(String(60))
    dialogue_role: Mapped[str | None] = mapped_column(String(20))
    source: Mapped[str] = mapped_column(String(20), default="manual", server_default="manual")
    timing_estimated: Mapped[bool] = mapped_column(Boolean, default=False, server_default="false")
    # Null for manually created segments (AI OFF).
    confidence: Mapped[float | None] = mapped_column(Numeric(4, 3))
    review_status: Mapped[SegmentReviewStatus] = mapped_column(
        enum_column(SegmentReviewStatus), default=SegmentReviewStatus.PENDING
    )
    # Uncertain speaker / unintelligible passage flagged for the reviewer (ops plan §03).
    flagged: Mapped[bool] = mapped_column(Boolean, default=False)
    critical: Mapped[bool] = mapped_column(Boolean, default=False, server_default="false")
    flag_note: Mapped[str | None] = mapped_column(Text)
    # Optimistic-concurrency counter for autosave.
    version: Mapped[int] = mapped_column(Integer, default=1)


class SegmentCorrection(IdMixin, TimestampMixin, Base):
    __tablename__ = "segment_corrections"

    segment_id: Mapped[uuid.UUID] = mapped_column(Uuid, ForeignKey("transcript_segments.id"), index=True)
    previous_text: Mapped[str] = mapped_column(Text)
    new_text: Mapped[str] = mapped_column(Text)
    corrected_by: Mapped[uuid.UUID] = mapped_column(Uuid, ForeignKey("users.id"))


class GlossaryTerm(IdMixin, TimestampMixin, Base):
    __tablename__ = "glossary_terms"
    __table_args__ = (UniqueConstraint("order_id", "term"),)

    order_id: Mapped[uuid.UUID] = mapped_column(Uuid, ForeignKey("orders.id"), index=True)
    term: Mapped[str] = mapped_column(String(200))
    expansion: Mapped[str | None] = mapped_column(Text)  # spelling note, role, or meaning
    category: Mapped[str | None] = mapped_column(String(40))  # name · place · legal · exhibit
