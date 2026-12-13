"""Users and worker profiles."""

from collections.abc import Sequence

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models import User, WorkerProfile
from app.models.enums import WORKER_ROLES, UserStatus, VerificationStatus


def by_auth_subject(db: Session, subject: str) -> User | None:
    return db.scalar(select(User).where(User.auth_provider_id == subject))


def by_email(db: Session, email: str) -> User | None:
    return db.scalar(select(User).where(User.email == email.strip().lower()))


def by_username(db: Session, username: str) -> User | None:
    return db.scalar(select(User).where(User.username == username.strip()))


def active_workers(db: Session) -> Sequence[User]:
    return db.scalars(select(User).where(User.role.in_(WORKER_ROLES), User.status == UserStatus.ACTIVE)).all()


def count_profiles(db: Session, status: VerificationStatus) -> int:
    return db.scalar(select(func.count()).where(WorkerProfile.verification_status == status)) or 0


def all_users(db: Session) -> Sequence[User]:
    return db.scalars(select(User).order_by(User.created_at.desc())).all()
