"""Assignments: worker queue, scope lookups and status counts."""

import uuid
from collections.abc import Sequence

from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session, joinedload, selectinload

from app.models import Assignment
from app.models.enums import EDITABLE_ASSIGNMENT_STATUSES, AssignmentRole, AssignmentStatus


def for_worker(db: Session, worker_id: uuid.UUID, statuses: Sequence[AssignmentStatus]) -> list[Assignment]:
    return list(
        db.scalars(
            select(Assignment)
            .options(joinedload(Assignment.order))
            .where(Assignment.worker_id == worker_id, Assignment.status.in_(statuses))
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
            )
            .order_by(Assignment.due_at)
        )
    )


def all_tasks(db: Session) -> list[Assignment]:
    """Every open/active task — used when a super admin browses the worker Tasks view."""
    return list(
        db.scalars(
            select(Assignment)
            .options(joinedload(Assignment.order))
            .where(Assignment.status.in_(_TASK_STATUSES))
            .order_by(Assignment.due_at)
        )
    )


def get_task(db: Session, task_id: uuid.UUID, *, lock: bool = False) -> Assignment | None:
    stmt = select(Assignment).options(joinedload(Assignment.order)).where(Assignment.id == task_id)
    if lock:
        stmt = stmt.with_for_update()
    return db.scalar(stmt)


def get_for_worker(db: Session, worker_id: uuid.UUID, assignment_id: uuid.UUID) -> Assignment | None:
    return db.scalar(
        select(Assignment)
        .options(joinedload(Assignment.order))
        .where(Assignment.id == assignment_id, Assignment.worker_id == worker_id)
    )


def editable_for_order(db: Session, worker_id: uuid.UUID, order_id: uuid.UUID) -> Assignment | None:
    return db.scalar(
        select(Assignment).where(
            Assignment.order_id == order_id,
            Assignment.worker_id == worker_id,
            Assignment.status.in_(EDITABLE_ASSIGNMENT_STATUSES),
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
    stmt = select(Assignment).options(selectinload(Assignment.order))
    if worker_id is not None:
        stmt = stmt.where(Assignment.worker_id == worker_id)
    if statuses is not None:
        stmt = stmt.where(Assignment.status.in_(statuses))
    stmt = (
        stmt.order_by(Assignment.updated_at.desc().nulls_last(), Assignment.created_at.desc())
        .limit(limit)
        .offset(offset)
    )
    return list(db.scalars(stmt).all())
