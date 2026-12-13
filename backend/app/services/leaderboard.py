"""Worker leaderboard — LexScribe weights: assessment 40% + QA quality index 60%."""

from __future__ import annotations

import uuid
from dataclasses import dataclass

from sqlalchemy.orm import Session

from app.models import User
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
    anonymized: bool = False


def _composite(assessment: float | None, qa: float | None) -> float | None:
    """Fixed weights: assessment 40%, QA index 60%. Missing side scales the other to 100%."""
    if assessment is None and qa is None:
        return None
    if assessment is None:
        return float(qa or 0)
    if qa is None:
        return float(assessment)
    return round(0.4 * assessment + 0.6 * qa, 2)


def build(db: Session, *, viewer: User | None = None, limit: int = 50) -> list[LeaderboardRow]:
    workers = users_repo.active_workers(db)
    scored: list[tuple[User, float, float | None, float | None]] = []
    for w in workers:
        a = assessments.average_assessment_score(db, w.id)
        q = reviews.quality_for(db, w)
        qi = float(q.index) if q.index is not None else None
        comp = _composite(a, qi)
        if comp is None:
            continue
        scored.append((w, comp, a, qi))

    scored.sort(key=lambda t: t[1], reverse=True)
    rows: list[LeaderboardRow] = []
    is_admin = viewer is not None and viewer.role in ADMIN_ROLES
    for i, (w, comp, a, qi) in enumerate(scored[:limit], start=1):
        show_name = is_admin or (viewer is not None and viewer.id == w.id)
        rows.append(
            LeaderboardRow(
                worker_id=w.id if show_name else uuid.UUID(int=0),
                display_name=w.full_name if show_name else f"Worker #{i}",
                assessment_score=a,
                qa_index=qi,
                composite=comp,
                rank=i,
                anonymized=not show_name,
            )
        )
    return rows


def me(db: Session, worker: User) -> LeaderboardRow | None:
    rows = build(db, viewer=worker, limit=500)
    for r in rows:
        if not r.anonymized and r.display_name == worker.full_name:
            return r
        # Match by recomputing own composite among anonymized list
    # Fallback: compute own row directly
    a = assessments.average_assessment_score(db, worker.id)
    q = reviews.quality_for(db, worker)
    qi = float(q.index) if q.index is not None else None
    comp = _composite(a, qi)
    if comp is None:
        return None
    rank = 1 + sum(1 for r in rows if r.composite > comp)
    return LeaderboardRow(
        worker_id=worker.id,
        display_name=worker.full_name,
        assessment_score=a,
        qa_index=qi,
        composite=comp,
        rank=rank,
        anonymized=False,
    )
