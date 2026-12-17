"""ORM models. Importing this package registers every table on Base.metadata (used by Alembic)."""

from .assessments import McqAssessmentSet, McqQuestion, McqResult, McqResultAnswer
from .assignments import Assignment, QaReview
from .audit import AuditLog
from .base import Base
from .finance import PaymentTier, RateTableEntry, Wallet, WalletTransaction
from .identity import User, WorkerProfile
from .orders import MediaFile, Order
from .payroll import PayrollRecord
from .resources import ResourceNote
from .sensitive import SensitiveIndex, SensitiveTag
from .transcription import GlossaryTerm, SegmentCorrection, Speaker, TranscriptionJob, TranscriptSegment

__all__ = [
    "Assignment",
    "AuditLog",
    "Base",
    "GlossaryTerm",
    "McqAssessmentSet",
    "McqQuestion",
    "McqResult",
    "McqResultAnswer",
    "MediaFile",
    "Order",
    "PaymentTier",
    "PayrollRecord",
    "QaReview",
    "RateTableEntry",
    "ResourceNote",
    "SegmentCorrection",
    "SensitiveIndex",
    "SensitiveTag",
    "Speaker",
    "TranscriptSegment",
    "TranscriptionJob",
    "User",
    "Wallet",
    "WalletTransaction",
    "WorkerProfile",
]
