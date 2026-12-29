"""Users and worker profiles."""

from collections.abc import Sequence

from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.errors import Conflict
from app.models import User, WorkerProfile
from app.models.enums import WORKER_ROLES, UserStatus, VerificationStatus


def by_auth_subject(db: Session, subject: str) -> User | None:
    return db.scalar(select(User).where(User.auth_provider_id == subject))


def by_email(db: Session, email: str) -> User | None:
    return db.scalar(select(User).where(User.email == email.strip().lower()))


def by_username(db: Session, username: str) -> User | None:
    """Capitals are ignored: Kibiru and kibiru are the same username."""
    return db.scalar(select(User).where(func.lower(User.username) == username.strip().lower()))


def flush_account(db: Session) -> None:
    """Write a new or renamed account. The database has the last word when two people pick a name at once."""
    try:
        db.flush()
    except IntegrityError as exc:
        db.rollback()
        name = "username" in str(exc.orig).lower()
        raise Conflict(
            "That username is already taken" if name else "An account with that email already exists",
            code="USERNAME_TAKEN" if name else "EMAIL_TAKEN",
        ) from exc


def active_workers(db: Session) -> Sequence[User]:
    return db.scalars(select(User).where(User.role.in_(WORKER_ROLES), User.status == UserStatus.ACTIVE)).all()


def count_profiles(db: Session, status: VerificationStatus) -> int:
    return db.scalar(select(func.count()).where(WorkerProfile.verification_status == status)) or 0


def all_users(db: Session) -> Sequence[User]:
    return db.scalars(select(User).where(User.status != UserStatus.DELETED).order_by(User.created_at.desc())).all()
