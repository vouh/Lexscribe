"""Approve an order and create its task in one step, so nothing sits approved but unassigned."""

from datetime import UTC, datetime

from sqlalchemy import select

from app.core.errors import DomainError
from app.models import User
from app.models.enums import ADMIN_ROLES, WORKER_ROLES, AssignmentRole, OrderStatus, UserStatus
from app.services import eligibility, intake, tasks
from app.services.scoping import is_scoping


def role_for(db, order) -> AssignmentRole:
    return AssignmentRole.PROOFREADER if is_scoping(db, order.id) else AssignmentRole.TRANSCRIBER


def options(db, order) -> dict:
    """Who can take this order now. Anyone else is left out, with a count so the list is not a mystery."""
    role = role_for(db, order)
    people = [
        user
        for user in db.scalars(
            select(User)
            .where(User.role.in_(WORKER_ROLES | ADMIN_ROLES), User.status == UserStatus.ACTIVE)
            .order_by(User.full_name)
        )
        if tasks._receives_work(user)
    ]
    able = [
        user
        for user in people
        if not eligibility.check(db, worker=user, profile=user.worker_profile, order=order, role=role, readiness=False)
    ]
    return {
        "role": role.value,
        "document_work": intake.document_only(db, order),
        "workers": sorted([{"id": str(u.id), "name": u.full_name, **__import__("app.services.routing",fromlist=["rank"]).rank(db,u,order)} for u in able],key=lambda r:-r["rank_score"]),
        "not_eligible": len(people) - len(able),
    }


def start(db, admin, order, *, due_at, worker_id, estimated_pay, pay_currency, override_reason=None):
    due = due_at if due_at.tzinfo else due_at.replace(tzinfo=UTC)
    if due <= datetime.now(UTC):
        raise DomainError("Choose a due date and time in the future")
    try:
        if order.status in {OrderStatus.ORDER_RECEIVED, OrderStatus.INTAKE_REVIEW}:
            intake.review_intake(db, admin, order, commit=False)
        return tasks.create_task(
            db, admin=admin, order_id=order.id, role=role_for(db, order), due_at=due, worker_id=worker_id,
            estimated_pay=estimated_pay, pay_currency=pay_currency, override_reason=override_reason,
        )  # fmt: skip
    except Exception:
        # Both steps or neither: a worker who can't take it must not leave the order half started.
        db.rollback()
        raise
