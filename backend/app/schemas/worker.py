"""Worker Dashboard request/response contracts. Mirrored in frontend/lib/api/worker-types.ts."""

import uuid
from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field

from app.models.enums import (
    AssignmentRole,
    AssignmentStatus,
    CaseType,
    ClearanceLevel,
    DeliveryTier,
    PayrollStatus,
    QaOutcome,
    SegmentReviewStatus,
    TranscriptType,
    VerbatimMode,
    VerificationStatus,
)


class _Out(BaseModel):
    model_config = ConfigDict(from_attributes=True)


# ---- Assignments ----


class OrderSummary(_Out):
    id: uuid.UUID
    reference: str
    matter_name: str | None
    transcript_type: TranscriptType
    case_type: CaseType
    delivery_tier: DeliveryTier
    verbatim_mode: VerbatimMode
    certification_required: bool
    timestamps_required: bool
    redacted_copy_required: bool
    ai_authorized: bool


class AssignmentOut(_Out):
    id: uuid.UUID
    role: AssignmentRole
    status: AssignmentStatus
    due_at: datetime
    accepted_at: datetime | None
    submitted_at: datetime | None
    order: OrderSummary
    audio_seconds: int
    low_confidence_segments: int
    contains_sensitive: bool
    estimated_pay: float
    pay_currency: str
    available_to_claim: bool


class DeclineIn(BaseModel):
    reason: str = Field(min_length=3, max_length=500)


class SubmitIn(BaseModel):
    # G2 · worker declaration: full recording played and checked
    verification_declared: bool


class SubmitOut(BaseModel):
    assignment: AssignmentOut
    sensitive_index_empty: bool
    sensitive_tag_count: int


# ---- Editor ----


class SpeakerOut(_Out):
    id: uuid.UUID
    label: str
    display_name: str | None


class SpeakerIn(BaseModel):
    label: str = Field(min_length=1, max_length=40)
    display_name: str | None = Field(default=None, max_length=120)


class SpeakerUpdate(BaseModel):
    display_name: str = Field(min_length=1, max_length=120)


class SegmentOut(_Out):
    id: uuid.UUID
    segment_index: int
    start_ms: int
    end_ms: int
    speaker_id: uuid.UUID | None
    text: str
    confidence: float | None
    review_status: SegmentReviewStatus
    flagged: bool
    flag_note: str | None
    version: int


class SegmentCreate(BaseModel):
    start_ms: int = Field(ge=0)
    end_ms: int = Field(ge=0)
    speaker_id: uuid.UUID | None = None
    text: str = ""


class SegmentPatch(BaseModel):
    """Autosave payload. `version` must match the stored version or the save is rejected (409)."""

    version: int
    text: str | None = None
    speaker_id: uuid.UUID | None = None
    verified: bool | None = None
    flagged: bool | None = None
    flag_note: str | None = Field(default=None, max_length=1000)


class MediaOut(BaseModel):
    url: str | None
    mime_type: str | None
    duration_seconds: int | None
    available: bool
    reason: str | None = None


class WorkspaceOut(BaseModel):
    assignment: AssignmentOut
    editable: bool
    confidence_threshold: float
    speakers: list[SpeakerOut]
    segments: list[SegmentOut]
    media: MediaOut


# ---- Glossary ----


class GlossaryTermOut(_Out):
    id: uuid.UUID
    term: str
    expansion: str | None
    category: str | None


# ---- QA ----


class QaReviewOut(BaseModel):
    id: uuid.UUID
    assignment_id: uuid.UUID
    order_reference: str
    role: AssignmentRole
    rubric_version: str
    accuracy: float | None
    formatting: float | None
    verification: float | None
    first_pass: float | None
    score: float | None
    outcome: QaOutcome
    error_categories: dict[str, int]
    critical_errors: int
    notes: str | None
    created_at: datetime


class QualityOut(BaseModel):
    index: float | None
    scored_jobs: int
    tier: str


class QaFeedbackOut(BaseModel):
    quality: QualityOut
    reviews: list[QaReviewOut]


class QaReviewIn(BaseModel):
    """Proofreader review of the transcriber's submission (G3 · Reviewed)."""

    accuracy: float | None = Field(default=None, ge=0, le=100)
    formatting: float | None = Field(default=None, ge=0, le=100)
    verification: float | None = Field(default=None, ge=0, le=100)
    first_pass: float | None = Field(default=None, ge=0, le=100)
    error_categories: dict[str, int] = Field(default_factory=dict)
    critical_errors: int = Field(default=0, ge=0)
    notes: str | None = Field(default=None, max_length=4000)
    approve: bool


# ---- Earnings ----


class EarningOut(BaseModel):
    id: uuid.UUID
    order_reference: str
    role: AssignmentRole
    calculated_amount: float
    retained_amount: float
    retention_release_at: datetime | None
    status: PayrollStatus
    paid_at: datetime | None
    created_at: datetime


class EarningsSummary(BaseModel):
    pending: float
    held: float
    payable: float
    paid: float
    this_month: float


class EarningsOut(BaseModel):
    summary: EarningsSummary
    records: list[EarningOut]


# ---- Profile ----


class Certification(BaseModel):
    name: str = Field(min_length=1, max_length=200)
    issuer: str = Field(min_length=1, max_length=200)
    expires_at: datetime | None = None


class ProfileOut(BaseModel):
    full_name: str
    email: str
    role: str
    skills: list[str]
    certifications: list[dict]
    csr_eligible: bool
    csr_number: str | None
    clearance_level: ClearanceLevel
    verification_status: VerificationStatus
    nda_signed: bool
    onboarding_test_passed: bool
    last_assessment_passed_at: datetime | None
    assessment_current: bool
    quality: QualityOut
    # Payout identity (WAP profile fields)
    country: str | None = None
    phone: str | None = None
    residence: str | None = None
    pay_tier: str = "unassigned"
    payout_currency: str = "USD"
    mobile_money_name: str | None = None
    mobile_money_provider: str | None = None


class ProfileUpdate(BaseModel):
    skills: list[str] | None = Field(default=None, max_length=20)
    certifications: list[Certification] | None = Field(default=None, max_length=20)
    csr_number: str | None = Field(default=None, max_length=50)
    country: str | None = Field(default=None, max_length=64)
    phone: str | None = Field(default=None, max_length=32)
    residence: str | None = Field(default=None, max_length=200)
    mobile_money_name: str | None = Field(default=None, max_length=60)
    mobile_money_provider: str | None = Field(default=None, max_length=32)
    payout_currency: str | None = Field(default=None, min_length=3, max_length=3)


# ---- Overview ----


class DailyOutput(BaseModel):
    date: str  # YYYY-MM-DD (UTC)
    audio_minutes: float


class OverviewOut(BaseModel):
    full_name: str
    active_jobs: int
    offers: int
    audio_seconds_7d: int
    quality: QualityOut
    earnings_this_month: float
    status_counts: dict[str, int]
    daily_output: list[DailyOutput]
    assignments: list[AssignmentOut]
    latest_reviews: list[QaReviewOut]
    clearance_level: ClearanceLevel | None
    csr_eligible: bool
    blockers: list[str]
