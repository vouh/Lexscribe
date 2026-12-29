"""Transcription work history — session-history pattern adapted to assignments (no RDP)."""

from __future__ import annotations

from sqlalchemy.orm import Session

from app.models import Assignment, Order, User
from app.models.enums import AssignmentStatus
from app.repositories import assignments as assignments_repo
from app.services import tasks


def list_for_worker(db: Session, worker: User, *, limit: int = 50, offset: int = 0) -> list[dict]:
    rows = assignments_repo.history(
        db,
        worker_id=worker.id,
        statuses=[
            AssignmentStatus.COMPLETED,
            AssignmentStatus.SUBMITTED_QA,
            AssignmentStatus.RETURNED,
            AssignmentStatus.IN_PROGRESS,
        ],
        limit=limit,
        offset=offset,
    )
    return [_row(a) for a in rows]


def list_for_admin(db: Session, *, limit: int = 100, offset: int = 0) -> list[dict]:
    rows = assignments_repo.history(db, limit=limit, offset=offset)
    return [
        {**_row(a), "worker": a.worker.full_name if a.worker else None, "delete_blocker": tasks.delete_blocker(db, a)}
        for a in rows
    ]


def _row(a: Assignment) -> dict:
    order: Order | None = getattr(a, "order", None)
    return {
        "id": str(a.id),
        "order_id": str(a.order_id),
        "order_reference": order.reference if order else None,
        "matter_name": order.matter_name if order else None,
        "role": a.role.value if a.role else None,
        "status": a.status.value if a.status else None,
        "transcript_type": order.transcript_type.value if order and order.transcript_type else None,
        "due_at": a.due_at.isoformat() if a.due_at else None,
        "accepted_at": a.accepted_at.isoformat() if a.accepted_at else None,
        "submitted_at": a.submitted_at.isoformat() if a.submitted_at else None,
        "created_at": a.created_at.isoformat() if a.created_at else None,
    }
