"""MCQ assessments for onboarding / pre-shift gates (ops plan §08). Ported from WAP."""

from __future__ import annotations

import uuid
from datetime import datetime
from decimal import Decimal

from sqlalchemy import Boolean, DateTime, ForeignKey, Integer, Numeric, String, Text, Uuid
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column, relationship

from .base import Base, IdMixin, TimestampMixin


class McqAssessmentSet(IdMixin, TimestampMixin, Base):
    __tablename__ = "mcq_assessment_sets"

    title: Mapped[str] = mapped_column(String(255))
    category: Mapped[str] = mapped_column(String(128))  # onboarding | preshift | training
    description: Mapped[str] = mapped_column(Text, default="", server_default="")
    instructions: Mapped[str] = mapped_column(Text, default="", server_default="")
    passing_score_pct: Mapped[Decimal] = mapped_column(Numeric(5, 2), default=Decimal("70"))
    is_timed: Mapped[bool] = mapped_column(Boolean, default=False, server_default="false")
    time_limit_minutes: Mapped[int | None] = mapped_column(Integer)
    is_active: Mapped[bool] = mapped_column(Boolean, default=False, server_default="false")
    allow_retakes: Mapped[bool] = mapped_column(Boolean, default=False, server_default="false")
    max_attempts: Mapped[int] = mapped_column(Integer, default=1, server_default="1")
    created_by: Mapped[uuid.UUID | None] = mapped_column(Uuid, ForeignKey("users.id"))

    questions: Mapped[list["McqQuestion"]] = relationship(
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
    marks: Mapped[Decimal] = mapped_column(Numeric(5, 2), default=Decimal("0"))

    assessment_set: Mapped[McqAssessmentSet] = relationship(back_populates="questions")


class McqResult(IdMixin, Base):
    __tablename__ = "mcq_results"

    worker_id: Mapped[uuid.UUID] = mapped_column(Uuid, ForeignKey("users.id"), index=True)
    assessment_set_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid, ForeignKey("mcq_assessment_sets.id", ondelete="SET NULL")
    )
    source_id: Mapped[uuid.UUID] = mapped_column(Uuid, index=True)
    title_snapshot: Mapped[str] = mapped_column(String(255), default="")
    score_pct: Mapped[Decimal] = mapped_column(Numeric(5, 2))
    passed: Mapped[bool] = mapped_column(Boolean)
    attempt_count: Mapped[int] = mapped_column(Integer, default=1)
    completed_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))

    answers: Mapped[list["McqResultAnswer"]] = relationship(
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

    result: Mapped[McqResult] = relationship(back_populates="answers")
