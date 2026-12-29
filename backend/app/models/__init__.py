"""ORM models. Importing this package registers every table on Base.metadata (used by Alembic)."""

from .access import AccessRole, AccessRolePermission, Permission, UserAccessRole
from .assessments import AssessmentAudio, McqAssessmentSet, McqQuestion, McqResult, McqResultAnswer
from .assignments import Assignment, QaReview, TaskClaim, WorkerRating
from .audit import AuditLog
from .base import Base
from .calendar import WorkingMonth
from .contact import ContactMessage
from .finance import PaymentTier, RateTableEntry, Wallet, WalletTransaction
from .identity import User, WorkerProfile
from .notifications import Notification
from .support import EmailOutbox, SupportMessage, SupportMessageHidden, SupportThread
from .orders import MediaFile, Order
from .payroll import PayrollRecord
from .resources import ResourceNote
from .redaction import RedactionRequest
from .sensitive import SensitiveIndex, SensitiveTag
from .transcription import GlossaryTerm, SegmentCorrection, Speaker, TranscriptionJob, TranscriptSegment
from .settings import OperationalSetting
from .production import OrderIntake, Quote, PaymentEvent, StripeEvent, DeliveryAttachment, DeliveryVersion, DeliveryVolume, RevisionRequest, FormatReport, WorkFile

__all__ = [
    "WorkingMonth",
    "AccessRole",
    "UserAccessRole",
    "AccessRolePermission",
    "Permission",
    "Assignment",
    "AssessmentAudio",
    "TaskClaim",
    "WorkerRating",
    "AuditLog",
    "Base",
    "ContactMessage",
    "GlossaryTerm",
    "McqAssessmentSet",
    "McqQuestion",
    "McqResult",
    "McqResultAnswer",
    "MediaFile",
    "Notification",
    "EmailOutbox",
    "SupportMessage",
    "SupportMessageHidden",
    "SupportThread",
    "Order",
    "OperationalSetting",
    "PaymentTier",
    "PayrollRecord",
    "QaReview",
    "RateTableEntry",
    "RedactionRequest",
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
