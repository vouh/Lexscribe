"""Assessment DTOs (worker take + admin builder)."""

from __future__ import annotations

import uuid
from datetime import datetime
from decimal import Decimal
from typing import Annotated, Literal

from pydantic import BaseModel, Field, StringConstraints, model_validator

Text = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=2000)]


class McqOption(BaseModel):
    key: str = Field(min_length=1, max_length=8)
    label: Text


class QuestionDetails(BaseModel):
    critical: bool = False
    practical_mode: Literal["manual", "assisted"] = "manual"
    rubric_version: str = "five-part-v1"
    reference_answer: str = Field(default="", max_length=50000)
    audio_id: uuid.UUID | None = None
    task_mode: Literal["transcribe", "proofread"] = "transcribe"
    transcript_type: Literal["texas_ufm", "federal", "plain_verbatim"] = "texas_ufm"
    starter_text: str = Field(default="", max_length=50000)


class McqQuestionIn(BaseModel):
    id: uuid.UUID | None = None  # empty for a new question
    prompt: Text
    options: list[McqOption] = Field(default_factory=list, max_length=6)
    correct_option_key: str = ""
    details: QuestionDetails = Field(default_factory=QuestionDetails)
    marks: Decimal = Field(gt=0, le=100, decimal_places=2)

    @model_validator(mode="after")
    def _answer_is_an_option(self):
        keys = [o.key for o in self.options]
        if (keys or self.correct_option_key) and (len(keys) < 2 or len(set(keys)) != len(keys) or self.correct_option_key not in keys):
            raise ValueError("Mark one of the options as the correct answer")
        return self


class McqQuestionOut(BaseModel):
    id: uuid.UUID
    prompt: str
    options: list
    correct_option_key: str | None = None  # omitted for workers taking a test
    sort_order: int
    marks: float


class AssessmentSetIn(BaseModel):
    title: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=255)]
    category: Literal["preshift", "onboarding", "training"] = "preshift"
    assessment_type: Literal["mcq", "audio", "written"] = "mcq"
    description: str = ""
    instructions: str = ""
    passing_score_pct: Decimal = Field(default=Decimal(70), ge=1, le=100)
    is_timed: bool = False
    time_limit_minutes: int | None = Field(default=None, ge=1, le=600)
    is_active: bool = False
    # Left out means unchanged, so a caller that does not know this setting cannot switch it off.
    is_compulsory: bool | None = None
    allow_retakes: bool = False
    max_attempts: int = Field(default=1, ge=1, le=100)

    @model_validator(mode="after")
    def _timed_needs_minutes(self):
        if self.is_timed and self.time_limit_minutes is None:
            raise ValueError("Enter the time limit in minutes")
        return self


class AssessmentBuilderIn(AssessmentSetIn):
    questions: list[McqQuestionIn] = Field(default_factory=list, max_length=100)

    @model_validator(mode="after")
    def validate_question_types(self):
        for question in self.questions:
            if self.assessment_type == "mcq" and len(question.options) < 2:
                raise ValueError("Multiple choice questions need at least two options")
            if self.assessment_type != "mcq" and (question.options or question.correct_option_key):
                raise ValueError("Written and audio tasks do not use answer options")
            if self.assessment_type == "audio":
                if not question.details.audio_id:
                    raise ValueError("Upload audio for each audio task")
                if question.details.task_mode == "proofread" and not question.details.starter_text.strip():
                    raise ValueError("Provide the transcript to proofread")
        return self


class AssessmentSetOut(BaseModel):
    assessment_type: str = "mcq"
    id: uuid.UUID
    title: str
    category: str
    description: str
    instructions: str
    passing_score_pct: float
    is_timed: bool
    time_limit_minutes: int | None
    is_active: bool
    is_compulsory: bool = False
    allow_retakes: bool
    max_attempts: int
    question_count: int = 0
    result_count: int = 0
    marks_total: float = 0


class AvailableAssessmentOut(BaseModel):
    assessment_type: str = "mcq"
    pending_review: bool = False
    is_compulsory: bool = False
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
    practical_mode: str = "manual"
    question_type: str = "mcq"
    task_mode: str | None = None
    transcript_type: str | None = None
    starter_text: str = ""
    audio: dict | None = None
    id: uuid.UUID
    prompt: str
    options: list
    sort_order: int
    marks: float


class McqSubmissionIn(BaseModel):
    answers: dict[str, str] = Field(default_factory=dict, max_length=100)


class McqResultOut(BaseModel):
    status: str = "graded"
    assessment_type: str = "mcq"
    feedback: str | None = None
    id: uuid.UUID
    source_id: uuid.UUID
    title_snapshot: str
    score_pct: float | None
    passed: bool | None
    attempt_count: int
    completed_at: datetime


class GradeLedgerRow(BaseModel):
    status: str = "graded"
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


class ManualGradeIn(BaseModel):
    rubric_version: str = Field(default="five-part-v1", max_length=40)
    rubric: dict[str, Decimal] = Field(default_factory=dict, max_length=5)
    critical_findings: list[str] = Field(default_factory=list, max_length=50)
    marks: dict[str, Decimal] = Field(min_length=1, max_length=100)
    feedback: str = Field(default="", max_length=5000)


class McqQuestionAdminOut(BaseModel):
    """Admin view of a question, including the correct answer."""

    id: uuid.UUID
    prompt: str
    options: list
    correct_option_key: str
    details: dict = Field(default_factory=dict)
    sort_order: int
    marks: float
