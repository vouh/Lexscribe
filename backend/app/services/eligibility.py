"""Assignment eligibility: who may accept which job (Functional Spec §6, ops plan §08-09).

Returns every failing reason rather than the first, so the worker sees what to fix.
"""

from datetime import UTC, datetime, timedelta

from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.models import Order, User, WorkerProfile
from app.models.enums import AssignmentRole, VerificationStatus
from app.repositories import assessments as assessments_repo
from app.repositories import assignments as assignments_repo

ROLE_SKILL = {
    AssignmentRole.TRANSCRIBER: "transcription",
    AssignmentRole.PROOFREADER: "proofreading",
}


def _aware(dt: datetime) -> datetime:
    return dt if dt.tzinfo else dt.replace(tzinfo=UTC)


def assessment_current(profile: WorkerProfile, now: datetime | None = None) -> bool:
    now = now or datetime.now(UTC)
    window = timedelta(hours=get_settings().preshift_assessment_valid_hours)
    passed = profile.last_assessment_passed_at
    return passed is not None and now - _aware(passed) <= window


def profile_blockers(profile: WorkerProfile | None, now: datetime | None = None, *, readiness=True) -> list[str]:
    """Gates that block accepting any job, whatever the order."""
    if profile is None:
        return ["Complete your expert profile"]
    reasons: list[str] = []
    if profile.verification_status != VerificationStatus.VERIFIED:
        reasons.append("Your profile has not been verified by an administrator")
    if profile.nda_signed_at is None:
        reasons.append("Sign the confidentiality agreement")
    if profile.onboarding_test_passed_at is None:
        reasons.append("Pass the onboarding formatting test")
    if readiness and not assessment_current(profile, now):
        reasons.append("Pass the current pre-shift assessment before accepting work")
    return reasons


def compulsory_blockers(db: Session, worker: User) -> list[str]:
    """Assessments an administrator made compulsory that this worker still has to pass."""
    reasons = []
    for assessment in assessments_repo.compulsory_not_passed(db, worker.id):
        result = assessments_repo.result_for(db, worker.id, assessment.id)
        attempts = assessment.max_attempts if assessment.allow_retakes else 1
        if result and result.status == "pending_review":
            reasons.append(f"Your compulsory assessment “{assessment.title}” is waiting for admin marking")
        elif result and result.attempt_count >= attempts:
            reasons.append(f"No attempts left for the compulsory assessment “{assessment.title}”. Contact an administrator")
        else:
            reasons.append(f"Pass the compulsory assessment “{assessment.title}” (pass mark {float(assessment.passing_score_pct):g}%)")
    return reasons


def check(
    db: Session,
    *,
    worker: User,
    profile: WorkerProfile | None,
    order: Order,
    role: AssignmentRole,
    now: datetime | None = None,
    readiness: bool = True,
) -> list[str]:
    if profile is None:
        return profile_blockers(None)
    reasons = profile_blockers(profile, now, readiness=readiness) + (compulsory_blockers(db, worker) if readiness else [])
    if "Texas" not in (profile.jurisdictions or []):
        reasons.append("Your profile is not approved for Texas work")
    if str(order.transcript_type) not in (profile.transcript_types or []):
        reasons.append("Your profile is not approved for this transcript format")

    if profile.clearance_level.rank < order.required_clearance.rank:
        reasons.append(f"This job needs {order.required_clearance} clearance")

    skill = ROLE_SKILL.get(role)
    if skill and skill not in {s.lower() for s in profile.skills}:
        reasons.append(f"Your profile does not list the {skill} skill")

    # CSR-signature jobs only to CSRs (Functional Spec §6)
    if role == AssignmentRole.CERTIFIER and not (profile.csr_eligible and profile.csr_number):
        reasons.append("Certification requires a verified Texas CSR")

    # Independent review is required for each order, including dual-role workers.
    if role in (AssignmentRole.PROOFREADER, AssignmentRole.CERTIFIER) and assignments_repo.has_transcribed(db, worker.id, order.id):
        reasons.append("You transcribed this order and cannot review it")

    return reasons
