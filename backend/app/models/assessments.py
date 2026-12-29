"""MCQ assessments for onboarding / pre-shift gates (ops plan §08). Ported from WAP."""

from __future__ import annotations

import uuid
from datetime import datetime
from decimal import Decimal

from sqlalchemy import JSON, BigInteger, Boolean, DateTime, ForeignKey, Integer, Numeric, String, Text, Uuid
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column, relationship

from .base import Base, IdMixin, TimestampMixin


class McqAssessmentSet(IdMixin, TimestampMixin, Base):
    __tablename__ = "mcq_assessment_sets"

    title: Mapped[str] = mapped_column(String(255))
    category: Mapped[str] = mapped_column(String(128))  # onboarding | preshift | training
    assessment_type: Mapped[str] = mapped_column(String(16), default="mcq", server_default="mcq")
    description: Mapped[str] = mapped_column(Text, default="", server_default="")
    instructions: Mapped[str] = mapped_column(Text, default="", server_default="")
    passing_score_pct: Mapped[Decimal] = mapped_column(Numeric(5, 2), default=Decimal(70))
    is_timed: Mapped[bool] = mapped_column(Boolean, default=False, server_default="false")
    time_limit_minutes: Mapped[int | None] = mapped_column(Integer)
    is_active: Mapped[bool] = mapped_column(Boolean, default=False, server_default="false")
    is_compulsory: Mapped[bool] = mapped_column(Boolean, default=False, server_default="false")
    allow_retakes: Mapped[bool] = mapped_column(Boolean, default=False, server_default="false")
    max_attempts: Mapped[int] = mapped_column(Integer, default=1, server_default="1")
    created_by: Mapped[uuid.UUID | None] = mapped_column(Uuid, ForeignKey("users.id"))

    questions: Mapped[list[McqQuestion]] = relationship(
        back_populates="assessment_set", cascade="all, delete-orphan"
    )


class McqQuestion(IdMixin, Base):
    __tablename__ = "mcq_questions"

    assessment_set_id: Mapped[uuid.UUID] = mapped_column(
        Uuid, ForeignKey("mcq_assessment_sets.id", ondelete="CASCADE"), index=True
    )
    prompt: Mapped[str] = mapped_column(Text)
    options: Mapped[list] = mapped_column(JSONB)  # [{key, label}, ...]
    correct_option_key: Mapped[str] = mapped_column(String(8))
    sort_order: Mapped[int] = mapped_column(Integer, default=0)
    marks: Mapped[Decimal] = mapped_column(Numeric(5, 2), default=Decimal(0))
    details: Mapped[dict] = mapped_column(JSON, default=dict)

    assessment_set: Mapped[McqAssessmentSet] = relationship(back_populates="questions")


class McqResult(IdMixin, Base):
    __tablename__ = "mcq_results"
    grading_snapshot: Mapped[dict] = mapped_column(JSON, default=dict, server_default="{}")

    worker_id: Mapped[uuid.UUID] = mapped_column(Uuid, ForeignKey("users.id"), index=True)
    assessment_set_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid, ForeignKey("mcq_assessment_sets.id", ondelete="SET NULL")
    )
    source_id: Mapped[uuid.UUID] = mapped_column(Uuid, index=True)
    title_snapshot: Mapped[str] = mapped_column(String(255), default="")
    score_pct: Mapped[Decimal | None] = mapped_column(Numeric(5, 2))
    passed: Mapped[bool | None] = mapped_column(Boolean)
    status: Mapped[str] = mapped_column(String(20), default="graded", server_default="graded")
    assessment_type: Mapped[str] = mapped_column(String(16), default="mcq", server_default="mcq")
    passing_score_snapshot: Mapped[Decimal] = mapped_column(Numeric(5, 2), default=Decimal(70))
    category_snapshot: Mapped[str] = mapped_column(String(128), default="training")
    graded_by: Mapped[uuid.UUID | None] = mapped_column(Uuid, ForeignKey("users.id"))
    graded_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    feedback: Mapped[str | None] = mapped_column(Text)
    attempt_count: Mapped[int] = mapped_column(Integer, default=1)
    completed_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))

    answers: Mapped[list[McqResultAnswer]] = relationship(
        back_populates="result", cascade="all, delete-orphan"
    )


class McqResultAnswer(IdMixin, Base):
    __tablename__ = "mcq_result_answers"

    mcq_result_id: Mapped[uuid.UUID] = mapped_column(
        Uuid, ForeignKey("mcq_results.id", ondelete="CASCADE"), index=True
    )
    question_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid, ForeignKey("mcq_questions.id", ondelete="SET NULL")
    )
    selected_option_key: Mapped[str] = mapped_column(String(8))
    is_correct: Mapped[bool] = mapped_column(Boolean)
    prompt_snapshot: Mapped[str | None] = mapped_column(Text)
    options_snapshot: Mapped[list | None] = mapped_column(JSONB)
    marks_snapshot: Mapped[Decimal | None] = mapped_column(Numeric(5, 2))
    answer_text: Mapped[str | None] = mapped_column(Text)
    details_snapshot: Mapped[dict | None] = mapped_column(JSON)
    earned_marks: Mapped[Decimal | None] = mapped_column(Numeric(5, 2))

    result: Mapped[McqResult] = relationship(back_populates="answers")


class AssessmentAudio(IdMixin, TimestampMixin, Base):
    __tablename__ = "assessment_audio"

    assessment_set_id: Mapped[uuid.UUID] = mapped_column(Uuid, ForeignKey("mcq_assessment_sets.id"), index=True)
    filename: Mapped[str] = mapped_column(String(200))
    r2_key: Mapped[str] = mapped_column(String(500))
    mime_type: Mapped[str] = mapped_column(String(100))
    size_bytes: Mapped[int] = mapped_column(BigInteger)
    scan_status: Mapped[str] = mapped_column(String(20), default="pending")
    duration_seconds: Mapped[float | None] = mapped_column(Numeric(12, 3))
    checksum: Mapped[str | None] = mapped_column(String(64))

    @property
    def kind(self):
        from .enums import MediaKind
        return MediaKind.ORIGINAL
