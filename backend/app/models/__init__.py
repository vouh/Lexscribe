"""ORM models. Importing this package registers every table on Base.metadata (used by Alembic)."""

from .access import AccessRole, AccessRolePermission, Permission, UserAccessRole
from .assessments import AssessmentAudio, McqAssessmentSet, McqQuestion, McqResult, McqResultAnswer
from .assignments import Assignment, QaReview, TaskClaim, WorkerRating
from .audit import AuditLog
from .base import Base
from .billing import BillingNumber
from .calendar import WorkingMonth
from .contact import ContactMessage
from .finance import Wallet, WalletTransaction
from .identity import User, WorkerProfile
from .notifications import Notification
from .orders import MediaFile, Order
from .payroll import PayrollRecord
from .production import (
    DeliveryAttachment,
    DeliveryVersion,
    DeliveryVolume,
    FormatReport,
    InvoiceTemplate,
    OrderIntake,
    PaymentEvent,
    Quote,
    RevisionRequest,
    StripeEvent,
    WorkFile,
)
from .redaction import RedactionRequest
from .resources import ResourceNote
from .sales import Lead, LeadEvent, LeadFollowup, LeadIntakeToken
from .sensitive import SensitiveIndex, SensitiveTag
from .settings import OperationalSetting
from .settlement import SettlementBatch, SettlementLine
from .support import EmailOutbox, SupportMessage, SupportMessageHidden, SupportThread
from .transcription import GlossaryTerm, SegmentCorrection, Speaker, TranscriptionJob, TranscriptSegment

__all__ = [
    "AccessRole",
    "AccessRolePermission",
    "AssessmentAttempt",
    "AssessmentAudience",
    "AssessmentAudio",
    "Assignment",
    "AuditArchive",
    "AuditArchiveItem",
    "AuditLog",
    "Base",
    "BillingNumber",
    "CertificateWording",
    "CertifierCredential",
    "ContactMessage",
    "ContentItem",
    "DeliveryAttachment",
    "DeliveryVersion",
    "DeliveryVolume",
    "EmailOutbox",
    "FormatReport",
    "GlossaryTerm",
    "InvoiceTemplate",
    "Lead",
    "LeadEvent",
    "LeadFollowup",
    "LeadIntakeToken",
    "LegalHold",
    "McqAssessmentSet",
    "McqQuestion",
    "McqResult",
    "McqResultAnswer",
    "MediaFile",
    "ModuleCompletion",
    "MultipartUpload",
    "Notification",
    "OperationalIssue",
    "OperationalSetting",
    "Order",
    "OrderControl",
    "OrderIntake",
    "PageCharge",
    "PaymentEvent",
    "PayrollRecord",
    "Permission",
    "ProcessingTerms",
    "QaReview",
    "QualificationRecord",
    "Quote",
    "RedactionRequest",
    "ResearchEntry",
    "ResourceAcknowledgement",
    "ResourceNote",
    "RetentionRule",
    "RetentionRun",
    "RevisionRequest",
    "RotaShift",
    "SegmentCorrection",
    "SensitiveIndex",
    "SensitiveTag",
    "SettlementBatch",
    "SettlementLine",
    "ShiftHandover",
    "Speaker",
    "StripeEvent",
    "SupportMessage",
    "SupportMessageHidden",
    "SupportThread",
    "TaskClaim",
    "TranscriptCertificate",
    "TranscriptSegment",
    "TranscriptionJob",
    "User",
    "UserAccessRole",
    "Wallet",
    "WalletTransaction",
    "WorkFile",
    "WorkerProfile",
    "WorkerRating",
    "WorkingMonth",
]

from .certification import CertificateWording, CertifierCredential, TranscriptCertificate
from .launch_controls import AuditArchive, AuditArchiveItem, LegalHold, RetentionRule, RetentionRun
from .operations_control import OperationalIssue, ShiftHandover
from .order_controls import MultipartUpload, OrderControl, PageCharge, ProcessingTerms
from .social import ContentItem, ResearchEntry, RotaShift
from .training import (
    AssessmentAttempt,
    AssessmentAudience,
    ModuleCompletion,
    QualificationRecord,
    ResourceAcknowledgement,
)
