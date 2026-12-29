"""Worker assignments: queue, scope checks, accept/decline and submit to QA."""

import uuid
from collections.abc import Sequence
from datetime import UTC, datetime, timedelta
from decimal import Decimal

from sqlalchemy import select
from sqlalchemy.orm import Session

from app import audit
from app.core import events, orchestration
from app.core.config import get_settings
from app.core.errors import Conflict, DomainError, EligibilityError, NotFound
from app.models import Assignment, Order, User
from app.models.enums import (
    ADMIN_ROLES,
    EDITABLE_ASSIGNMENT_STATUSES,
    AssignmentRole,
    AssignmentStatus,
    OrderStatus,
    SegmentReviewStatus,
)

# Recent submissions stay on Submitted Tasks; older rows move to Work History.
SUBMITTED_RECENT_DAYS = 14
from app.redaction import harvest
from app.repositories import assignments as assignments_repo
from app.repositories import orders as orders_repo
from app.repositories import transcripts as transcripts_repo
from app.schemas.worker import AssignmentOut, OrderSummary
from app.services import access, eligibility

# What a worker sees in their queue. Declined offers drop out.
VISIBLE_STATUSES = (
    AssignmentStatus.OFFERED,
    AssignmentStatus.WAITING_APPROVAL,
    AssignmentStatus.IN_PROGRESS,
    AssignmentStatus.RETURNED,
    AssignmentStatus.SUBMITTED_QA,
    AssignmentStatus.COMPLETED,
)


def to_out(db: Session, rows: Sequence[Assignment], viewer: User | None = None) -> list[AssignmentOut]:
    """viewer: whose claims decide between "Claim" and "Waiting" on open tasks. Others' claims stay private."""
    from app.rules import format_profile

    claimed = assignments_repo.claimed_task_ids(db, viewer.id) if viewer else set()

    def is_open(a: Assignment) -> bool:
        return a.worker_id is None and a.status in (AssignmentStatus.OFFERED, AssignmentStatus.WAITING_APPROVAL)

    def status_for_viewer(a: Assignment) -> AssignmentStatus:
        if not is_open(a):
            return a.status
        return AssignmentStatus.WAITING_APPROVAL if a.id in claimed else AssignmentStatus.OFFERED

    order_ids = list({a.order_id for a in rows})
    audio = orders_repo.audio_seconds(db, order_ids)
    low = transcripts_repo.low_confidence_counts(db, order_ids, get_settings().ai_confidence_threshold)
    sensitive = set(transcripts_repo.orders_with_tags(db, order_ids))
    documents = set()
    if order_ids:
        from app.models.production import OrderIntake
        for record in db.scalars(select(OrderIntake).where(OrderIntake.order_id.in_(order_ids))):
            if record.details.get("contains_sensitive") is True:
                sensitive.add(record.order_id)
            if record.details.get("service") == "proofreading" and record.details.get("file_count") == 0:
                documents.add(record.order_id)
    return [
        AssignmentOut(
            id=a.id,
            role=a.role,
            status=status_for_viewer(a),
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
            available_to_claim=is_open(a) and a.id not in claimed,
            document_work=a.order_id in documents,
            format_profile=format_profile(
                a.order.transcript_type,
                verbatim_mode=str(getattr(a.order.verbatim_mode, "value", a.order.verbatim_mode)),
            ),
        )
        for a in rows
    ]


def list_for_worker(
    db: Session, worker: User, statuses: Sequence[AssignmentStatus] = VISIBLE_STATUSES
) -> list[Assignment]:
    return assignments_repo.for_worker(db, worker.id, statuses)


def task_board(db: Session, worker: User) -> list[Assignment]:
    """The worker Tasks page and dashboard: open tasks plus the worker's own. Super admins see every task."""
    # Compare by value so reload / StrEnum identity quirks never hide the board.
    if str(getattr(worker.role, "value", worker.role)) == "super_admin":
        return assignments_repo.all_tasks(db)
    return assignments_repo.tasks_for_worker(db, worker.id)


def get_scoped(db: Session, worker: User, assignment_id: uuid.UUID, *, change: bool = False) -> Assignment:
    """Load an assignment only if it belongs to this worker. Others get 404, never 403 (no existence leak).

    Super admins may open any assignment (worker dashboard oversight / local testing). Other staff need a role that
    covers tasks or QA for work that is not their own, and more than viewing to `change` it.
    """
    if worker.role in ADMIN_ROLES or str(getattr(worker.role, "value", worker.role)) == "super_admin":
        a = assignments_repo.get_task(db, assignment_id)
        needs = ("tasks.edit", "qa.approve") if change else ("tasks.view", "qa.view")
        if a is None or a.status == AssignmentStatus.DECLINED or (a.worker_id != worker.id and not access.can(db, worker, *needs)):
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
    if a.role == AssignmentRole.CERTIFIER:
        raise Conflict("Certification reviews are read-only. Return changes for independent review.", code="CERTIFIER_READ_ONLY")
    if a.status not in EDITABLE_ASSIGNMENT_STATUSES:
        raise Conflict(f"Assignment is {a.status} and can no longer be edited", code="NOT_EDITABLE")


def accept(db: Session, worker: User, assignment_id: uuid.UUID) -> Assignment:
    a = get_scoped(db, worker, assignment_id, change=True)
    if a.status != AssignmentStatus.OFFERED:
        raise Conflict(f"Assignment is already {a.status}")
    from app.services.intake import require_payment, require_recordings
    require_payment(db, a.order)
    require_recordings(db, a.order)

    reasons = eligibility.check(db, worker=worker, profile=worker.worker_profile, order=a.order, role=a.role)
    if reasons:
        raise EligibilityError(reasons)

    now = datetime.now(UTC)
    a.status = AssignmentStatus.IN_PROGRESS
    a.accepted_at = now
    from app.services.scoping import is_scoping
    if (a.role == AssignmentRole.TRANSCRIBER or is_scoping(db, a.order_id)) and a.order.status == OrderStatus.ASSIGNED:
        orchestration.transition(a.order, OrderStatus.DRAFT_IN_PROGRESS)

    audit.record(db, actor_id=worker.id, action="assignment.accepted", entity_type="assignment", entity_id=a.id)
    db.commit()
    events.emit(events.ASSIGNMENT_ACCEPTED, {"assignment_id": str(a.id), "order_id": str(a.order_id)})
    return a


def decline(db: Session, worker: User, assignment_id: uuid.UUID, reason: str) -> Assignment:
    a = get_scoped(db, worker, assignment_id, change=True)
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


def submit(
    db: Session,
    worker: User,
    assignment_id: uuid.UUID,
    verification_declared: bool,
    *,
    include_timestamps: bool = True,
    gaps_confirmed: bool = False,
) -> tuple[Assignment, int]:
    """G2 · Verified: hand the transcript to independent QA. Returns (assignment, harvested tag count)."""
    from app.validation import lint_segments
    from app.validation.coverage import require_confirmed
    from app.validation.format_lint import BLOCKING

    a = get_scoped(db, worker, assignment_id, change=True)
    require_editable(a)
    if a.role != AssignmentRole.TRANSCRIBER:
        raise DomainError("Proofreaders submit a QA review instead", code="WRONG_ROLE")
    if not verification_declared:
        raise DomainError("Confirm you played and checked the full recording", code="DECLARATION_REQUIRED")

    segments = transcripts_repo.segments_for_order(db, a.order_id)
    if not segments:
        raise DomainError("The transcript is empty", code="EMPTY_TRANSCRIPT")
    from app.rules.templates import resolve_template
    resolve_template(a.order, strict=True)
    unchecked = [s.segment_index for s in segments if s.review_status == SegmentReviewStatus.PENDING]
    if unchecked:
        raise DomainError(
            f"{len(unchecked)} segment(s) need verification (first: #{min(unchecked) + 1})",
            code="UNVERIFIED_SEGMENTS",
        )

    speakers = {s.id: (s.display_name or f"Speaker {s.label}") for s in transcripts_repo.speakers_for_order(db, a.order_id)}
    lint = lint_segments(
        transcript_type=str(getattr(a.order.transcript_type, "value", a.order.transcript_type)),
        verbatim_mode=str(getattr(a.order.verbatim_mode, "value", a.order.verbatim_mode)),
        segments=segments,
        speaker_name=speakers,
        order=a.order,
        glossary=transcripts_repo.glossary_for_order(db, a.order_id),
    )
    from app.models.production import FormatReport
    from app.services.redaction_workflow import current_hash
    db.add(FormatReport(order_id=a.order_id, worker_id=worker.id, result=lint.as_dict(), source_hash=current_hash(db, a.order)))
    if not lint.ok:
        db.commit()
        first = next((i.message for i in lint.issues if i.code in BLOCKING), "Format validation failed")
        raise DomainError(f"Format check failed: {first}", code="FORMAT_LINT_FAILED")

    gaps = require_confirmed(db, a.order_id, segments, gaps_confirmed)

    # Persist final-package timestamp preference on the order for preview/export.
    a.order.timestamps_required = bool(include_timestamps)
    if not include_timestamps:
        a.order.timestamp_mode = "off"
    elif a.order.timestamp_mode in (None, "off"):
        a.order.timestamp_mode = "speaker_change"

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
        meta={"order_id": str(order.id), "sensitive_tags": tag_count, "index_empty": index.is_empty, "coverage_gaps_confirmed": gaps},
    )
    _ensure_proofreader_task(db, transcription=a, submitter=worker)
    db.commit()
    events.emit(events.TRANSCRIPT_SUBMITTED, {"assignment_id": str(a.id), "order_id": str(order.id)})
    return a, tag_count


def _ensure_proofreader_task(db: Session, *, transcription: Assignment, submitter: User) -> None:
    """Open a proofreading task for an independent reviewer after submission."""
    existing = db.scalar(
        select(Assignment.id).where(
            Assignment.order_id == transcription.order_id,
            Assignment.role == AssignmentRole.PROOFREADER,
            Assignment.status != AssignmentStatus.DECLINED,
        )
    )
    if existing is not None:
        return
    db.add(
        Assignment(
            order_id=transcription.order_id,
            worker_id=None,
            role=AssignmentRole.PROOFREADER,
            status=AssignmentStatus.OFFERED,
            due_at=datetime.now(UTC) + timedelta(days=2),
            estimated_pay=Decimal(str(transcription.estimated_pay or 0)),
            pay_currency=(transcription.pay_currency or "USD").upper(),
        )
    )
