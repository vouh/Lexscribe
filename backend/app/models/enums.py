"""Domain enums shared by models, schemas and services."""

from enum import StrEnum


class UserRole(StrEnum):
    CLIENT = "client"
    TRANSCRIBER = "transcriber"
    PROOFREADER = "proofreader"
    CERTIFIER = "certifier"
    ADMIN = "admin"
    SUPER_ADMIN = "super_admin"


WORKER_ROLES = frozenset({UserRole.TRANSCRIBER, UserRole.PROOFREADER, UserRole.CERTIFIER})
ADMIN_ROLES = frozenset({UserRole.ADMIN, UserRole.SUPER_ADMIN})


class UserStatus(StrEnum):
    ACTIVE = "active"
    PENDING = "pending"
    SUSPENDED = "suspended"
    # Deleted for good, but the row stays because orders, pay or the audit log still name this person.
    DELETED = "deleted"


class TranscriptType(StrEnum):
    TEXAS_UFM = "texas_ufm"
    FEDERAL = "federal"
    PLAIN_VERBATIM = "plain_verbatim"


class CaseType(StrEnum):
    CIVIL = "civil"
    CRIMINAL_APPEAL = "criminal_appeal"
    JUVENILE = "juvenile"
    PARENTAL_RIGHTS = "parental_rights"
    TERMINATION = "termination"
    NON_COURT = "non_court"


class DeliveryTier(StrEnum):
    STANDARD = "standard"
    EXPEDITED = "expedited"
    RUSH = "rush"
    SAME_DAY = "same_day"


class VerbatimMode(StrEnum):
    TRUE = "true"
    CLEAN = "clean"


class ClearanceLevel(StrEnum):
    """Ordered lowest → highest. A worker sees jobs at or below their clearance."""

    STANDARD = "standard"
    CONFIDENTIAL = "confidential"
    RESTRICTED = "restricted"

    @property
    def rank(self) -> int:
        return list(ClearanceLevel).index(self)


class VerificationStatus(StrEnum):
    PENDING = "pending"
    VERIFIED = "verified"
    REJECTED = "rejected"


class OrderStatus(StrEnum):
    """Ops plan v1.1 §03 state machine."""

    ORDER_RECEIVED = "order_received"
    INTAKE_REVIEW = "intake_review"
    ELIGIBILITY_CHECK = "eligibility_check"
    ASSIGNED = "assigned"
    DRAFT_IN_PROGRESS = "draft_in_progress"
    VERIFICATION = "verification"
    INDEPENDENT_QA = "independent_qa"
    REWORK_REQUIRED = "rework_required"
    APPROVED_FOR_DELIVERY = "approved_for_delivery"
    DELIVERED = "delivered"
    SETTLEMENT_ELIGIBLE = "settlement_eligible"


class AssignmentRole(StrEnum):
    TRANSCRIBER = "transcriber"
    PROOFREADER = "proofreader"
    CERTIFIER = "certifier"


class AssignmentStatus(StrEnum):
    OFFERED = "offered"
    WAITING_APPROVAL = "waiting_approval"
    IN_PROGRESS = "in_progress"
    SUBMITTED_QA = "submitted_qa"
    RETURNED = "returned"
    COMPLETED = "completed"
    DECLINED = "declined"


EDITABLE_ASSIGNMENT_STATUSES = frozenset({AssignmentStatus.IN_PROGRESS, AssignmentStatus.RETURNED})


class MediaKind(StrEnum):
    ORIGINAL = "original"
    WORKING = "working"
    EXPORT = "export"
    DELIVERY = "delivery"
    SOURCE_TRANSCRIPT = "source_transcript"
    DISCARDED_UPLOAD = "discarded_upload"


class ScanStatus(StrEnum):
    PENDING = "pending"
    CLEAN = "clean"
    INFECTED = "infected"


class JobStatus(StrEnum):
    QUEUED = "queued"
    RUNNING = "running"
    DONE = "done"
    FAILED = "failed"


class SegmentReviewStatus(StrEnum):
    PENDING = "pending"
    VERIFIED = "verified"
    CORRECTED = "corrected"


class SensitiveTagType(StrEnum):
    """Inline marker codes, written in the transcript as {{SENS:<CODE>}} (Functional Spec §2, §8)."""

    SSN = "SSN"
    DL = "DL"
    PASSPORT = "PASSPORT"
    TAXID = "TAXID"
    FINANCIAL = "FINANCIAL"
    DOB = "DOB"
    ADDRESS = "ADDRESS"
    MINOR = "MINOR"
    OTHER = "OTHER"


class RedactionStatus(StrEnum):
    """Derived redacted-copy workflow (tag → review → approve → generate)."""

    PENDING_REVIEW = "pending_review"
    PENDING_APPROVAL = "pending_approval"
    APPROVED = "approved"
    REJECTED = "rejected"
    GENERATED = "generated"


class QaOutcome(StrEnum):
    PASS = "pass"
    REWORK_REQUIRED = "rework_required"
    BLOCKED = "blocked"  # critical error: release blocked until resolved (ops plan §06)


class PayrollStatus(StrEnum):
    PENDING = "pending"
    HELD = "held"  # 5% retention inside the 7-day window
    PAYABLE = "payable"
    PAID = "paid"
    DISPUTED = "disputed"


class WalletTxType(StrEnum):
    PAYROLL_CREDIT = "payroll_credit"
    ADJUSTMENT = "adjustment"
    PAYOUT = "payout"


class PaymentTierUnit(StrEnum):
    PER_HOUR = "per_hour"
    PER_DAY = "per_day"
    PER_WEEK = "per_week"
    PER_MONTH = "per_month"
    PER_TASK = "per_task"
