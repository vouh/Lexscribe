"""MCQ assessment sets, questions and results."""

import uuid
from collections.abc import Sequence

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models import User
from app.models.assessments import McqAssessmentSet, McqQuestion, McqResult


def all_sets(db: Session) -> Sequence[McqAssessmentSet]:
    return db.scalars(select(McqAssessmentSet).order_by(McqAssessmentSet.title)).all()


def active_sets(db: Session) -> Sequence[McqAssessmentSet]:
    return db.scalars(
        select(McqAssessmentSet).where(McqAssessmentSet.is_active.is_(True)).order_by(McqAssessmentSet.title)
    ).all()


def compulsory_not_passed(db: Session, worker_id: uuid.UUID) -> Sequence[McqAssessmentSet]:
    """Active compulsory assessments this worker has not passed yet."""
    passed = select(McqResult.id).where(
        McqResult.worker_id == worker_id, McqResult.source_id == McqAssessmentSet.id, McqResult.passed.is_(True)
    )
    return db.scalars(
        select(McqAssessmentSet)
        .where(McqAssessmentSet.is_active.is_(True), McqAssessmentSet.is_compulsory.is_(True), ~passed.exists())
        .order_by(McqAssessmentSet.title)
    ).all()


def questions(db: Session, set_id: uuid.UUID) -> list[McqQuestion]:
    return list(
        db.scalars(
            select(McqQuestion)
            .where(McqQuestion.assessment_set_id == set_id)
            .order_by(McqQuestion.sort_order, McqQuestion.id)
        ).all()
    )


def result_count(db: Session, set_id: uuid.UUID) -> int:
    return db.scalar(select(func.count()).where(McqResult.source_id == set_id)) or 0


def result_for(db: Session, worker_id: uuid.UUID, source_id: uuid.UUID) -> McqResult | None:
    return db.scalar(select(McqResult).where(McqResult.worker_id == worker_id, McqResult.source_id == source_id)
                     .order_by(McqResult.attempt_count.desc(), McqResult.completed_at.desc()).limit(1))


def results_for_worker(db: Session, worker_id: uuid.UUID) -> Sequence[McqResult]:
    return db.scalars(
        select(McqResult).where(McqResult.worker_id == worker_id).order_by(McqResult.completed_at.desc())
    ).all()


def ledger(db: Session) -> Sequence[tuple[McqResult, User]]:
    return db.execute(
        select(McqResult, User).join(User, User.id == McqResult.worker_id).order_by(McqResult.completed_at.desc())
    ).all()
