"""Worker assignments: queue, scope checks, accept/decline and submit to QA."""

import uuid
from collections.abc import Sequence
from datetime import UTC, datetime

from sqlalchemy.orm import Session

from app import audit
from app.core import events, orchestration
from app.core.config import get_settings
from app.core.errors import Conflict, DomainError, EligibilityError, NotFound
from app.models import Assignment, Order, User
from app.models.enums import (
    EDITABLE_ASSIGNMENT_STATUSES,
    AssignmentRole,
    AssignmentStatus,
    OrderStatus,
    SegmentReviewStatus,
)
from app.redaction import harvest
from app.repositories import assignments as assignments_repo
from app.repositories import orders as orders_repo
from app.repositories import transcripts as transcripts_repo
from app.schemas.worker import AssignmentOut, OrderSummary
from app.services import eligibility

# What a worker sees in their queue. Declined offers drop out.
VISIBLE_STATUSES = (
    AssignmentStatus.OFFERED,
    AssignmentStatus.WAITING_APPROVAL,
    AssignmentStatus.IN_PROGRESS,
    AssignmentStatus.RETURNED,
    AssignmentStatus.SUBMITTED_QA,
    AssignmentStatus.COMPLETED,
)


def to_out(db: Session, rows: Sequence[Assignment]) -> list[AssignmentOut]:
    order_ids = list({a.order_id for a in rows})
    audio = orders_repo.audio_seconds(db, order_ids)
    low = transcripts_repo.low_confidence_counts(db, order_ids, get_settings().ai_confidence_threshold)
    sensitive = transcripts_repo.orders_with_tags(db, order_ids)
    return [
        AssignmentOut(
            id=a.id,
            role=a.role,
            status=a.status,
            due_at=a.due_at,
            accepted_at=a.accepted_at,
            submitted_at=a.submitted_at,
            order=OrderSummary.model_validate(a.order),
            audio_seconds=audio.get(a.order_id, 0),
            # Offers show counts only; segment content is never exposed before acceptance.
            low_confidence_segments=low.get(a.order_id, 0),
            contains_sensitive=a.order_id in sensitive,
            estimated_pay=float(a.estimated_pay or 0),
            pay_currency=a.pay_currency,
            available_to_claim=a.worker_id is None and a.status == AssignmentStatus.OFFERED,
        )
        for a in rows
    ]


def list_for_worker(
    db: Session, worker: User, statuses: Sequence[AssignmentStatus] = VISIBLE_STATUSES
) -> list[Assignment]:
    return assignments_repo.for_worker(db, worker.id, statuses)


def get_scoped(db: Session, worker: User, assignment_id: uuid.UUID) -> Assignment:
    """Load an assignment only if it belongs to this worker. Others get 404, never 403 (no existence leak).

    Super admins may open any assignment (worker dashboard oversight / local testing).
    """
    if str(getattr(worker.role, "value", worker.role)) == "super_admin":
        a = assignments_repo.get_task(db, assignment_id)
        if a is None or a.status == AssignmentStatus.DECLINED:
            raise NotFound("Assignment not found")
        return a
    a = assignments_repo.get_for_worker(db, worker.id, assignment_id)
    if a is None or a.status == AssignmentStatus.DECLINED:
        raise NotFound("Assignment not found")
    return a


def require_content_access(a: Assignment) -> None:
    """Transcript content and media are only visible once the worker has accepted the job."""
    if a.status in (AssignmentStatus.OFFERED, AssignmentStatus.WAITING_APPROVAL):
        raise DomainError("Start the assigned task or wait for admin approval before opening its transcript", code="NOT_APPROVED")


def require_editable(a: Assignment) -> None:
    if a.status not in EDITABLE_ASSIGNMENT_STATUSES:
        raise Conflict(f"Assignment is {a.status} and can no longer be edited", code="NOT_EDITABLE")


def accept(db: Session, worker: User, assignment_id: uuid.UUID) -> Assignment:
    a = get_scoped(db, worker, assignment_id)
    if a.status != AssignmentStatus.OFFERED:
        raise Conflict(f"Assignment is already {a.status}")

    reasons = eligibility.check(db, worker=worker, profile=worker.worker_profile, order=a.order, role=a.role)
    if reasons:
        raise EligibilityError(reasons)

    now = datetime.now(UTC)
    a.status = AssignmentStatus.IN_PROGRESS
    a.accepted_at = now
    if a.role == AssignmentRole.TRANSCRIBER and a.order.status == OrderStatus.ASSIGNED:
        orchestration.transition(a.order, OrderStatus.DRAFT_IN_PROGRESS)

    audit.record(db, actor_id=worker.id, action="assignment.accepted", entity_type="assignment", entity_id=a.id)
    db.commit()
    events.emit(events.ASSIGNMENT_ACCEPTED, {"assignment_id": str(a.id), "order_id": str(a.order_id)})
    return a


def decline(db: Session, worker: User, assignment_id: uuid.UUID, reason: str) -> Assignment:
    a = get_scoped(db, worker, assignment_id)
    if a.status != AssignmentStatus.OFFERED:
        raise Conflict("Only offers can be declined")
    a.status = AssignmentStatus.DECLINED
    a.decline_reason = reason
    audit.record(
        db,
        actor_id=worker.id,
        action="assignment.declined",
        entity_type="assignment",
        entity_id=a.id,
        meta={"reason": reason},
    )
    db.commit()
    # The assignment router re-offers the job to the next eligible worker.
    events.emit(events.ASSIGNMENT_DECLINED, {"assignment_id": str(a.id), "order_id": str(a.order_id)})
    return a


def submit(db: Session, worker: User, assignment_id: uuid.UUID, verification_declared: bool) -> tuple[Assignment, int]:
    """G2 · Verified: hand the transcript to independent QA. Returns (assignment, harvested tag count)."""
    a = get_scoped(db, worker, assignment_id)
    require_editable(a)
    if a.role != AssignmentRole.TRANSCRIBER:
        raise DomainError("Proofreaders submit a QA review instead", code="WRONG_ROLE")
    if not verification_declared:
        raise DomainError("Confirm you played and checked the full recording", code="DECLARATION_REQUIRED")

    segments = transcripts_repo.segments_for_order(db, a.order_id)
    if not segments:
        raise DomainError("The transcript is empty", code="EMPTY_TRANSCRIPT")
    unchecked = [s.segment_index for s in segments if s.review_status == SegmentReviewStatus.PENDING and not s.flagged]
    if unchecked:
        raise DomainError(
            f"{len(unchecked)} segment(s) are not verified or flagged (first: #{min(unchecked) + 1})",
            code="UNVERIFIED_SEGMENTS",
        )

    index = harvest(db, order_id=a.order_id, segments=segments, actor_id=worker.id)

    order: Order = a.order
    if order.status == OrderStatus.DRAFT_IN_PROGRESS:
        orchestration.transition(order, OrderStatus.VERIFICATION)
    orchestration.transition(order, OrderStatus.INDEPENDENT_QA)

    a.status = AssignmentStatus.SUBMITTED_QA
    a.submitted_at = datetime.now(UTC)
    a.verification_declared = True
    tag_count = len(index.entries)
    audit.record(
        db,
        actor_id=worker.id,
        action="transcript.submitted",
        entity_type="assignment",
        entity_id=a.id,
        meta={"order_id": str(order.id), "sensitive_tags": tag_count, "index_empty": index.is_empty},
    )
    db.commit()
    events.emit(events.TRANSCRIPT_SUBMITTED, {"assignment_id": str(a.id), "order_id": str(order.id)})
    return a, tag_count
