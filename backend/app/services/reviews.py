"""QA reviews: what a worker reads about their own work, and the proofreader's review action (G3)."""

import uuid
from datetime import UTC, datetime

from sqlalchemy.orm import Session

from app import audit
from app.core import orchestration
from app.core.config import get_settings
from app.core.errors import Conflict, DomainError
from app.models import QaReview, User
from app.models.enums import AssignmentRole, AssignmentStatus, OrderStatus, QaOutcome
from app.repositories import assignments as assignments_repo
from app.repositories import reviews as reviews_repo
from app.schemas.worker import QaReviewIn, QaReviewOut, QualityOut
from app.services import assignments
from app.services.qa import ERROR_CATEGORIES, QUALITY_WINDOW, job_score, quality_index


def _out(r: QaReview) -> QaReviewOut:
    return QaReviewOut(
        id=r.id,
        assignment_id=r.assignment_id,
        order_reference=r.assignment.order.reference,
        role=r.assignment.role,
        rubric_version=r.rubric_version,
        accuracy=r.accuracy,
        formatting=r.formatting,
        verification=r.verification,
        first_pass=r.first_pass,
        score=r.score,
        outcome=r.outcome,
        error_categories=r.error_categories or {},
        critical_errors=r.critical_errors,
        notes=r.notes,
        created_at=r.created_at,
    )


def reviews_for_worker(db: Session, worker: User, limit: int | None = None) -> list[QaReviewOut]:
    return [_out(r) for r in reviews_repo.reviews_for_worker(db, worker.id, limit)]


def quality_for(db: Session, worker: User) -> QualityOut:
    q = quality_index(reviews_repo.recent_scores(db, worker.id, QUALITY_WINDOW))
    return QualityOut(index=q.value, scored_jobs=q.scored_jobs, tier=q.tier)


def submit_review(db: Session, reviewer: User, assignment_id: uuid.UUID, body: QaReviewIn) -> QaReviewOut:
    """A proofreader scores the transcriber's submission and either approves it or returns it for rework."""
    mine = assignments.get_scoped(db, reviewer, assignment_id)
    assignments.require_editable(mine)
    if mine.role != AssignmentRole.PROOFREADER:
        raise DomainError("Only proofreader assignments record QA reviews", code="WRONG_ROLE")

    unknown = set(body.error_categories) - set(ERROR_CATEGORIES)
    if unknown:
        raise DomainError(f"Unknown error categories: {', '.join(sorted(unknown))}", code="INVALID_CATEGORY")

    reviewed = assignments_repo.submitted_transcription(db, mine.order_id)
    if reviewed is None:
        raise Conflict("There is no submitted transcript waiting for review on this order")
    if reviewed.worker_id == reviewer.id:
        raise DomainError("You cannot review your own transcript", code="SELF_REVIEW")

    score = job_score(body.accuracy, body.formatting, body.verification, body.first_pass)
    from app.repositories import transcripts as transcripts_repo
    if body.approve and any(s.flagged and s.critical for s in transcripts_repo.segments_for_order(db, mine.order_id)):
        raise Conflict("Resolve critical segment flags before approving")
    # Critical errors block release whatever the arithmetic says (ops plan §06).
    if body.critical_errors > 0:
        outcome = QaOutcome.BLOCKED
    elif body.approve:
        outcome = QaOutcome.PASS
    else:
        outcome = QaOutcome.REWORK_REQUIRED
    if outcome == QaOutcome.PASS and score is None:
        raise DomainError("Score all four rubric dimensions before approving", code="INCOMPLETE_RUBRIC")

    review = QaReview(
        assignment_id=reviewed.id,
        reviewer_id=reviewer.id,
        rubric_version=get_settings().qa_rubric_version,
        accuracy=body.accuracy,
        formatting=body.formatting,
        verification=body.verification,
        first_pass=body.first_pass,
        score=score,
        outcome=outcome,
        error_categories={k: v for k, v in body.error_categories.items() if v > 0},
        critical_errors=body.critical_errors,
        notes=body.notes,
    )
    db.add(review)

    now = datetime.now(UTC)
    order = mine.order
    if outcome == QaOutcome.PASS:
        # Proofreading is complete; hold delivery for an admin's final sign-off.
        mine.status = AssignmentStatus.SUBMITTED_QA
        mine.submitted_at = now
    else:
        orchestration.transition(order, OrderStatus.REWORK_REQUIRED)
        # The proofreader's own assignment stays open to re-review the resubmission.
        reviewed.status = AssignmentStatus.RETURNED

    audit.record(
        db,
        actor_id=reviewer.id,
        action="qa.reviewed",
        entity_type="assignment",
        entity_id=reviewed.id,
        meta={"outcome": outcome.value, "score": score, "critical_errors": body.critical_errors},
    )
    db.commit()
    db.refresh(review)
    return _out(review)
