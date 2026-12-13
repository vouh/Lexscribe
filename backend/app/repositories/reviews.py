"""QA reviews and payroll records as seen by a worker."""

import uuid

from sqlalchemy import select
from sqlalchemy.orm import Session, joinedload

from app.models import Assignment, PayrollRecord, QaReview


def reviews_for_worker(db: Session, worker_id: uuid.UUID, limit: int | None = None) -> list[QaReview]:
    stmt = (
        select(QaReview)
        .join(Assignment, QaReview.assignment_id == Assignment.id)
        .options(joinedload(QaReview.assignment).joinedload(Assignment.order))
        .where(Assignment.worker_id == worker_id)
        .order_by(QaReview.created_at.desc())
    )
    if limit:
        stmt = stmt.limit(limit)
    return list(db.scalars(stmt))


def recent_scores(db: Session, worker_id: uuid.UUID, limit: int) -> list[float]:
    """Newest-first scored reviews for the quality index."""
    return list(
        db.scalars(
            select(QaReview.score)
            .join(Assignment, QaReview.assignment_id == Assignment.id)
            .where(Assignment.worker_id == worker_id, QaReview.score.is_not(None))
            .order_by(QaReview.created_at.desc())
            .limit(limit)
        )
    )


def payroll_for_worker(db: Session, worker_id: uuid.UUID) -> list[PayrollRecord]:
    return list(
        db.scalars(
            select(PayrollRecord)
            .options(joinedload(PayrollRecord.order))
            .where(PayrollRecord.worker_id == worker_id)
            .order_by(PayrollRecord.created_at.desc())
        )
    )
