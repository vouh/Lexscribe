"""Assessment DTOs (worker take + admin builder)."""

from __future__ import annotations

import uuid
from datetime import datetime
from decimal import Decimal

from pydantic import BaseModel, Field


class McqQuestionIn(BaseModel):
    prompt: str
    options: list[dict]  # [{key, label}]
    correct_option_key: str
    sort_order: int = 0
    marks: Decimal = Decimal("0")


class McqQuestionOut(BaseModel):
    id: uuid.UUID
    prompt: str
    options: list
    correct_option_key: str | None = None  # omitted for workers taking a test
    sort_order: int
    marks: float


class AssessmentSetIn(BaseModel):
    title: str
    category: str = "preshift"
    description: str = ""
    instructions: str = ""
    passing_score_pct: Decimal = Decimal("70")
    is_timed: bool = False
    time_limit_minutes: int | None = None
    is_active: bool = False
    allow_retakes: bool = False
    max_attempts: int = 1


class AssessmentSetOut(BaseModel):
    id: uuid.UUID
    title: str
    category: str
    description: str
    instructions: str
    passing_score_pct: float
    is_timed: bool
    time_limit_minutes: int | None
    is_active: bool
    allow_retakes: bool
    max_attempts: int
    question_count: int = 0
    result_count: int = 0
    marks_total: float = 0


class AvailableAssessmentOut(BaseModel):
    id: uuid.UUID
    title: str
    category: str
    description: str
    instructions: str
    is_timed: bool
    time_limit_minutes: int | None
    passing_score_pct: float
    question_count: int
    best_score_pct: float | None = None
    passed: bool | None = None
    attempts: int = 0
    allow_retakes: bool
    max_attempts: int
    retakes_remaining: int = 0
    can_attempt: bool = True
    attempt_blocked_reason: str | None = None


class QuestionForWorkerOut(BaseModel):
    id: uuid.UUID
    prompt: str
    options: list
    sort_order: int
    marks: float


class McqSubmissionIn(BaseModel):
    answers: dict[str, str] = Field(default_factory=dict)


class McqResultOut(BaseModel):
    id: uuid.UUID
    source_id: uuid.UUID
    title_snapshot: str
    score_pct: float
    passed: bool
    attempt_count: int
    completed_at: datetime


class GradeLedgerRow(BaseModel):
    kind: str = "mcq"
    result_id: uuid.UUID
    source_id: uuid.UUID
    title: str
    worker_id: uuid.UUID
    worker_display_name: str
    score_pct: float | None
    passed: bool | None
    completed_at: datetime | None


class ScorePatchIn(BaseModel):
    score_pct: Decimal


class McqQuestionAdminOut(BaseModel):
    """Admin view of a question, including the correct answer."""

    id: uuid.UUID
    prompt: str
    options: list
    correct_option_key: str
    sort_order: int
    marks: float
