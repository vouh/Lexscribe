"""Assignments: worker queue, scope lookups and status counts."""

import uuid
from collections.abc import Sequence

from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session, joinedload, selectinload

from app.models import Assignment, TaskClaim
from app.models.enums import EDITABLE_ASSIGNMENT_STATUSES, AssignmentRole, AssignmentStatus


def for_worker(db: Session, worker_id: uuid.UUID, statuses: Sequence[AssignmentStatus]) -> list[Assignment]:
    return list(
        db.scalars(
            select(Assignment)
            .options(joinedload(Assignment.order))
            .where(Assignment.worker_id == worker_id, Assignment.status.in_(statuses), Assignment.published)
            .order_by(Assignment.due_at)
        )
    )


_TASK_STATUSES = (
    AssignmentStatus.OFFERED,
    AssignmentStatus.WAITING_APPROVAL,
    AssignmentStatus.IN_PROGRESS,
    AssignmentStatus.RETURNED,
    AssignmentStatus.SUBMITTED_QA,
    AssignmentStatus.COMPLETED,
)


def tasks_for_worker(db: Session, worker_id: uuid.UUID) -> list[Assignment]:
    return list(
        db.scalars(
            select(Assignment)
            .options(joinedload(Assignment.order))
            .where(
                or_(Assignment.worker_id == worker_id, Assignment.worker_id.is_(None)),
                Assignment.status.in_(_TASK_STATUSES),
                Assignment.published,
            )
            .order_by(Assignment.due_at)
        )
    )


def all_tasks(db: Session) -> list[Assignment]:
    """Every published task — used when a super admin browses the worker Tasks view."""
    return list(
        db.scalars(
            select(Assignment)
            .options(joinedload(Assignment.order))
            .where(Assignment.status.in_(_TASK_STATUSES), Assignment.published)
            .order_by(Assignment.due_at)
        )
    )


def get_task(db: Session, task_id: uuid.UUID, *, lock: bool = False) -> Assignment | None:
    stmt = select(Assignment).options(joinedload(Assignment.order)).where(Assignment.id == task_id)
    if lock:
        # Only the task row: PostgreSQL refuses to lock the outer-joined order.
        stmt = stmt.with_for_update(of=Assignment)
    return db.scalar(stmt)


def get_for_worker(db: Session, worker_id: uuid.UUID, assignment_id: uuid.UUID) -> Assignment | None:
    return db.scalar(
        select(Assignment)
        .options(joinedload(Assignment.order))
        .where(Assignment.id == assignment_id, Assignment.worker_id == worker_id, Assignment.published)
    )


def editable_for_order(db: Session, worker_id: uuid.UUID, order_id: uuid.UUID) -> Assignment | None:
    return db.scalar(
        select(Assignment).where(
            Assignment.order_id == order_id,
            Assignment.worker_id == worker_id,
            Assignment.status.in_(EDITABLE_ASSIGNMENT_STATUSES),
            Assignment.published,
        )
    )


def claims(db: Session, task_id: uuid.UUID, status: str = "pending") -> list[TaskClaim]:
    return list(
        db.scalars(
            select(TaskClaim)
            .options(joinedload(TaskClaim.worker))
            .where(TaskClaim.assignment_id == task_id, TaskClaim.status == status)
            .order_by(TaskClaim.claimed_at)
        )
    )


def waiting_claims(db: Session) -> int:
    """Claims an admin still has to answer, over all open tasks."""
    return db.scalar(
        select(func.count(TaskClaim.id))
        .join(Assignment, Assignment.id == TaskClaim.assignment_id)
        .where(TaskClaim.status == "pending", Assignment.status == AssignmentStatus.WAITING_APPROVAL)
    ) or 0


def claim_by(db: Session, task_id: uuid.UUID, worker_id: uuid.UUID) -> TaskClaim | None:
    return db.scalar(select(TaskClaim).where(TaskClaim.assignment_id == task_id, TaskClaim.worker_id == worker_id))


def claimed_task_ids(db: Session, worker_id: uuid.UUID) -> set[uuid.UUID]:
    """Tasks where this worker is waiting for an answer."""
    return set(
        db.scalars(
            select(TaskClaim.assignment_id).where(TaskClaim.worker_id == worker_id, TaskClaim.status == "pending")
        )
    )


def has_transcribed(db: Session, worker_id: uuid.UUID, order_id: uuid.UUID) -> bool:
    """True when the worker holds (or held) the transcriber role on this order."""
    return (
        db.scalar(
            select(Assignment.id).where(
                Assignment.order_id == order_id,
                Assignment.worker_id == worker_id,
                Assignment.role == AssignmentRole.TRANSCRIBER,
                Assignment.status != AssignmentStatus.DECLINED,
            )
        )
        is not None
        # Started the transcript before an admin gave the task to someone else.
        or db.scalar(
            select(TaskClaim.id)
            .join(Assignment, Assignment.id == TaskClaim.assignment_id)
            .where(
                Assignment.order_id == order_id,
                Assignment.role == AssignmentRole.TRANSCRIBER,
                TaskClaim.worker_id == worker_id,
                TaskClaim.status == "withdrawn",
            )
        )
        is not None
    )


def submitted_transcription(db: Session, order_id: uuid.UUID) -> Assignment | None:
    return db.scalar(
        select(Assignment).where(
            Assignment.order_id == order_id,
            Assignment.role == AssignmentRole.TRANSCRIBER,
            Assignment.status == AssignmentStatus.SUBMITTED_QA,
        )
    )


def count_by_status(db: Session, status: AssignmentStatus) -> int:
    return db.scalar(select(func.count()).where(Assignment.status == status)) or 0


def history(
    db: Session,
    *,
    worker_id: uuid.UUID | None = None,
    statuses: Sequence[AssignmentStatus] | None = None,
    limit: int = 50,
    offset: int = 0,
) -> list[Assignment]:
    """Most recently touched assignments, optionally for one worker and status set."""
    stmt = select(Assignment).options(selectinload(Assignment.order), selectinload(Assignment.worker))
    if worker_id is not None:
        stmt = stmt.where(Assignment.worker_id == worker_id, Assignment.published)
    if statuses is not None:
        stmt = stmt.where(Assignment.status.in_(statuses))
    stmt = (
        stmt.order_by(Assignment.updated_at.desc().nulls_last(), Assignment.created_at.desc())
        .limit(limit)
        .offset(offset)
    )
    return list(db.scalars(stmt).all())
