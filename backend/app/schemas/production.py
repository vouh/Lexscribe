"""Saved intake contract shared by the portal, quoting and production."""

from datetime import date, datetime
from decimal import Decimal
from typing import Literal

from pydantic import BaseModel, Field, model_validator

from app.models.enums import CaseType, DeliveryTier, TranscriptType, VerbatimMode


class IntakeIn(BaseModel):
    intake_token: str | None = Field(default=None, max_length=100)
    processing_terms_version: str | None = Field(default=None, max_length=40)
    # Name, email and billing contact fall back to the signed-in client's account.
    client_name: str = Field(default="", max_length=200)
    firm: str = Field(default="", max_length=200)
    contact_email: str = Field(default="", max_length=320)
    billing_contact: str = Field(default="", max_length=254)
    matter_name: str = Field(min_length=2, max_length=300)
    cause_number: str = Field(default="", max_length=100)
    court: str = Field(default="", max_length=200)
    county: str = Field(default="", max_length=100)
    jurisdiction: Literal["Texas"] = "Texas"
    service: Literal["transcription", "proofreading"] = "transcription"
    certification_required: bool = False
    transcript_type: TranscriptType
    proceeding_type: Literal[
        "hearing", "trial", "motion", "deposition", "euo", "sworn_statement", "non_court"
    ]
    verbatim_mode: VerbatimMode = VerbatimMode.TRUE
    case_type: CaseType
    filed_public: bool
    # No longer offered. Refused, not ignored, so nobody believes a redacted copy is coming.
    redacted_copy_required: Literal[False] = False
    redaction_decision_maker: str = Field(default="", max_length=200)
    standing_protection: str = Field(default="", max_length=4000)
    # Recordings only. Both are 0 when the client sends just a document to correct.
    audio_seconds: int = Field(ge=0, le=3_600_000)
    file_count: int = Field(ge=0, le=100)
    speakers: int = Field(ge=1, le=100)
    audio_quality: Literal["good", "poor"]
    heavy_accents: bool = False
    language: str = Field(default="English", min_length=2, max_length=100)
    interpreter: str = Field(default="", max_length=200)
    speaker_names: str = Field(default="", max_length=4000)
    template_options: dict = Field(default_factory=dict)
    timestamp_mode: Literal["off", "periodic", "speaker_change"] = "off"
    timestamp_interval_seconds: int = Field(default=60, ge=1, le=3600)
    exhibit_handling: str = Field(default="", max_length=2000)
    delivery_formats: list[Literal["pdf", "docx"]] = Field(default_factory=lambda: ["pdf", "docx"])
    multi_volume: str = Field(default="", max_length=2000)
    delivery_tier: DeliveryTier
    hard_deadline: datetime | None = None
    # The date the client picked. It sets the turnaround and, unlike a fixed deadline, needs no reviewed quote.
    needed_by: date | None = None
    nda_required: bool = True
    confidentiality_accepted: bool
    glossary: list[dict[str, str]] = Field(default_factory=list, max_length=500)
    reference_notes: str = Field(default="", max_length=5000)

    @model_validator(mode="after")
    def validate_gates(self):
        from app.rules.templates import validate_options

        if self.certification_required and self.transcript_type == TranscriptType.PLAIN_VERBATIM:
            raise ValueError("Plain verbatim cannot be certified")
        if not self.confidentiality_accepted:
            raise ValueError("Accept the confidentiality and data-handling terms")
        if self.transcript_type != TranscriptType.PLAIN_VERBATIM and self.verbatim_mode != VerbatimMode.TRUE:
            raise ValueError("Court formats require true verbatim")
        if (self.transcript_type == TranscriptType.PLAIN_VERBATIM) != (self.proceeding_type == "non_court"):
            raise ValueError("Proceeding type must match the transcript format")
        if bool(self.file_count) != bool(self.audio_seconds):
            raise ValueError("Give both the number of recordings and their length")
        if not self.file_count and self.service != "proofreading":
            raise ValueError("Transcription needs at least one recording")
        if not self.delivery_formats:
            raise ValueError("Select at least one delivery format")
        if any(not g.get("term", "").strip() for g in self.glossary):
            raise ValueError("Each glossary entry requires a term")
        validate_options(self.template_options)
        return self


class UploadIn(BaseModel):
    filename: str = Field(min_length=1, max_length=200)
    mime_type: Literal[
        "audio/mpeg",
        "audio/wav",
        "audio/x-wav",
        "audio/mp4",
        "audio/ogg",
        "audio/webm",
        "video/mp4",
        "video/webm",
        "application/pdf",
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    ]
    size_bytes: int = Field(gt=0, le=5_000_000_000)
    kind: Literal["recording", "reference", "transcript"] = "recording"


class QuoteDecision(BaseModel):
    amount: Decimal | None = Field(default=None, gt=0, le=1_000_000, decimal_places=2)
    reason: str = Field(min_length=5, max_length=2000)


class RevisionIn(BaseModel):
    reason: str = Field(min_length=10, max_length=5000)


class RevisionDecision(BaseModel):
    approve: bool
    notes: str = Field(min_length=5, max_length=2000)


class RedactionDecision(BaseModel):
    approve: bool
    notes: str = Field(min_length=5, max_length=2000)
    include_timestamps: bool = False
