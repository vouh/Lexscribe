"""Admin task publishing and the worker claim approval workflow."""

import uuid
from datetime import UTC, datetime
from decimal import Decimal

from sqlalchemy import select
from sqlalchemy.orm import Session, joinedload

from app import audit
from app.core import events, orchestration
from app.core.errors import Conflict, EligibilityError, NotFound
from app.models import Assignment, Order, User
from app.models.enums import WORKER_ROLES, AssignmentRole, AssignmentStatus, OrderStatus, UserStatus
from app.repositories import assignments as assignments_repo
from app.services import eligibility


def list_orders(db: Session) -> list[Order]:
    return list(
        db.scalars(
            select(Order)
            .where(Order.status.in_((OrderStatus.ELIGIBILITY_CHECK, OrderStatus.ASSIGNED)))
            .order_by(Order.created_at.desc())
        ).all()
    )


def list_tasks(db: Session, *, claims_only: bool = False) -> list[Assignment]:
    stmt = select(Assignment).options(joinedload(Assignment.order), joinedload(Assignment.worker))
    if claims_only:
        stmt = stmt.where(Assignment.status == AssignmentStatus.WAITING_APPROVAL)
    return list(db.scalars(stmt.order_by(Assignment.created_at.desc())).unique().all())


def create_task(
    db: Session,
    *,
    admin: User,
    order_id: uuid.UUID,
    role: AssignmentRole,
    due_at: datetime,
    worker_id: uuid.UUID | None,
    estimated_pay: Decimal,
    pay_currency: str,
) -> Assignment:
    order = db.get(Order, order_id)
    if order is None:
        raise NotFound("Order not found")
    if order.status == OrderStatus.ELIGIBILITY_CHECK:
        orchestration.transition(order, OrderStatus.ASSIGNED)
    elif order.status != OrderStatus.ASSIGNED:
        raise Conflict("Only orders that passed intake and eligibility can be published as tasks")
    if worker_id is not None:
        worker = db.get(User, worker_id)
        if worker is None or worker.role not in WORKER_ROLES or worker.status != UserStatus.ACTIVE:
            raise NotFound("Active worker not found")
    task = Assignment(
        order_id=order.id,
        worker_id=worker_id,
        role=role,
        status=AssignmentStatus.OFFERED,
        due_at=due_at,
        estimated_pay=estimated_pay,
        pay_currency=pay_currency.upper(),
    )
    db.add(task)
    db.flush()
    audit.record(
        db,
        actor_id=admin.id,
        action="task.published",
        entity_type="assignment",
        entity_id=task.id,
        meta={"order_id": str(order.id), "worker_id": str(worker_id) if worker_id else None},
    )
    db.commit()
    return assignments_repo.get_task(db, task.id) or task


def get_worker_task(db: Session, worker: User, task_id: uuid.UUID) -> Assignment:
    task = assignments_repo.get_task(db, task_id)
    if task is None:
        raise NotFound("Task not found")
    # Super admins may open any task for oversight / local testing.
    if str(getattr(worker.role, "value", worker.role)) == "super_admin":
        return task
    if task.worker_id is not None and task.worker_id != worker.id:
        raise NotFound("Task not found")
    return task


def claim_task(db: Session, worker: User, task_id: uuid.UUID) -> Assignment:
    task = assignments_repo.get_task(db, task_id, lock=True)
    if task is None or task.worker_id is not None:
        raise NotFound("Open task not found")
    if task.status != AssignmentStatus.OFFERED:
        raise Conflict("This task is no longer open")
    reasons = eligibility.check(db, worker=worker, profile=worker.worker_profile, order=task.order, role=task.role)
    if reasons:
        raise EligibilityError(reasons)
    task.worker_id = worker.id
    task.status = AssignmentStatus.WAITING_APPROVAL
    audit.record(db, actor_id=worker.id, action="task.claim_requested", entity_type="assignment", entity_id=task.id)
    db.commit()
    return assignments_repo.get_task(db, task.id) or task


def approve_claim(db: Session, admin: User, task_id: uuid.UUID) -> Assignment:
    task = assignments_repo.get_task(db, task_id, lock=True)
    if task is None or task.status != AssignmentStatus.WAITING_APPROVAL or task.worker_id is None:
        raise Conflict("This task has no pending claim")
    task.status = AssignmentStatus.IN_PROGRESS
    task.accepted_at = datetime.now(UTC)
    if task.role == AssignmentRole.TRANSCRIBER and task.order.status == OrderStatus.ASSIGNED:
        orchestration.transition(task.order, OrderStatus.DRAFT_IN_PROGRESS)
    audit.record(db, actor_id=admin.id, action="task.claim_approved", entity_type="assignment", entity_id=task.id)
    db.commit()
    events.emit(events.ASSIGNMENT_ACCEPTED, {"assignment_id": str(task.id), "order_id": str(task.order_id)})
    return assignments_repo.get_task(db, task.id) or task


def reject_claim(db: Session, admin: User, task_id: uuid.UUID) -> Assignment:
    task = assignments_repo.get_task(db, task_id, lock=True)
    if task is None or task.status != AssignmentStatus.WAITING_APPROVAL or task.worker_id is None:
        raise Conflict("This task has no pending claim")
    task.worker_id = None
    task.status = AssignmentStatus.OFFERED
    task.accepted_at = None
    audit.record(db, actor_id=admin.id, action="task.claim_rejected", entity_type="assignment", entity_id=task.id)
    db.commit()
    return assignments_repo.get_task(db, task.id) or task
