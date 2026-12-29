"""Admin rankings: assessment 40%, recorded reviews 60% (QA and normalized admin stars)."""

from __future__ import annotations

import uuid
from dataclasses import dataclass

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.errors import Forbidden
from app.models import User, WorkerRating
from app.models.enums import ADMIN_ROLES
from app.repositories import users as users_repo
from app.services import assessments, reviews


@dataclass
class LeaderboardRow:
    worker_id: uuid.UUID
    display_name: str
    assessment_score: float | None
    qa_index: float | None
    composite: float
    rank: int
    review_stars: float | None = None
    review_score: float | None = None
    anonymized: bool = False


def _composite(assessment: float | None, review: float | None) -> float | None:
    """Assessment 40%, reviews 60%. Use only available evidence when a side is missing."""
    if assessment is None and review is None:
        return None
    if assessment is None:
        return float(review or 0)
    if review is None:
        return float(assessment)
    return round(0.4 * assessment + 0.6 * review, 2)


def build(db: Session, *, viewer: User | None = None, limit: int = 50) -> list[LeaderboardRow]:
    if viewer is None or viewer.role not in ADMIN_ROLES:
        raise Forbidden("Expert rankings are available to admins only")
    workers = users_repo.active_workers(db)
    ratings = dict(db.execute(select(WorkerRating.worker_id, func.avg(WorkerRating.stars)).group_by(WorkerRating.worker_id)).all())
    scored = []
    for w in workers:
        a = assessments.average_assessment_score(db, w.id)
        q = reviews.quality_for(db, w)
        qi = float(q.index) if q.index is not None else None
        stars = float(ratings[w.id]) if w.id in ratings else None
        review_parts = [value for value in (qi, stars * 20 if stars is not None else None) if value is not None]
        review_score = round(sum(review_parts) / len(review_parts), 2) if review_parts else None
        comp = _composite(a, review_score)
        if comp is None:
            continue
        scored.append((w, comp, a, qi, stars, review_score))

    scored.sort(key=lambda t: (-t[1], t[0].full_name.casefold(), str(t[0].id)))
    rows: list[LeaderboardRow] = []
    previous, rank = None, 0
    for i, (w, comp, a, qi, stars, review_score) in enumerate(scored[:limit], start=1):
        if comp != previous:
            rank = i
        previous = comp
        rows.append(
            LeaderboardRow(
                worker_id=w.id,
                display_name=w.full_name,
                assessment_score=a,
                qa_index=qi,
                composite=comp,
                rank=rank,
                review_stars=round(stars, 2) if stars is not None else None,
                review_score=review_score,
            )
        )
    return rows


