"""Admin reviews: one to five stars and a comment; included in admin worker rankings."""

from sqlalchemy import select
from sqlalchemy.orm import aliased

from app import audit
from app.core.errors import NotFound
from app.models import User, WorkerRating
from app.models.enums import UserRole, UserStatus

RATED_ROLES = (UserRole.TRANSCRIBER, UserRole.PROOFREADER, UserRole.CERTIFIER)


def overview(db) -> list[dict]:
    """Every current worker, plus anyone already reviewed, with their reviews newest first."""
    admin = aliased(User)
    given: dict = {}
    for rating, name in db.execute(
        select(WorkerRating, admin.full_name)
        .join(admin, admin.id == WorkerRating.rated_by)
        .order_by(WorkerRating.created_at.desc())
    ):
        given.setdefault(rating.worker_id, []).append(
            {
                "id": str(rating.id),
                "stars": rating.stars,
                "comment": rating.comment,
                "by": name,
                "created_at": rating.created_at,
            }
        )
    workers = db.scalars(select(User).where(User.role.in_(RATED_ROLES), User.status != UserStatus.DELETED).order_by(User.full_name))
    return [
        {
            "id": str(w.id),
            "name": w.full_name,
            "email": w.email,
            "role": w.role.value,
            "average": round(sum(r["stars"] for r in rows) / len(rows), 1) if rows else None,
            "reviews": rows,
        }
        for w in workers
        for rows in [given.get(w.id, [])]
        if rows or w.status == UserStatus.ACTIVE
    ]


def rate(db, admin, worker_id, stars: int, comment: str) -> None:
    worker = db.get(User, worker_id)
    if worker is None or worker.role not in RATED_ROLES:
        raise NotFound("Expert not found")
    db.add(WorkerRating(worker_id=worker_id, rated_by=admin.id, stars=stars, comment=comment.strip()))
    audit.record(
        db, actor_id=admin.id, action="worker.rated", entity_type="user", entity_id=worker_id, meta={"stars": stars}
    )  # fmt: skip
    db.commit()


def remove(db, admin, rating_id) -> None:
    rating = db.get(WorkerRating, rating_id)
    if rating is None:
        raise NotFound("Review not found")
    audit.record(
        db, actor_id=admin.id, action="worker.rating_removed", entity_type="user", entity_id=rating.worker_id,
        meta={"stars": rating.stars, "comment": rating.comment},
    )  # fmt: skip
    db.delete(rating)
    db.commit()
