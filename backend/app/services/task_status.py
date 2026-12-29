"""The status an admin can pick for a task. Each choice runs the real step, so pay, access and the order follow."""

from datetime import UTC, datetime

from sqlalchemy import select

from app import audit
from app.core import orchestration
from app.core.errors import Conflict, EligibilityError, NotFound
from app.models import Assignment
from app.models.enums import AssignmentRole, OrderStatus
from app.models.enums import AssignmentStatus as S
from app.repositories import assignments as assignments_repo
from app.services import assignments, eligibility, tasks

LABELS = {
    "open": "Open to claim",
    "assigned": "Assigned, not started",
    "in_progress": "In progress",
    "submitted_qa": "In QA",
    "returned": "Returned",
    "completed": "Completed",
}


def current(task: Assignment) -> str:
    if task.status in (S.OFFERED, S.WAITING_APPROVAL):
        if task.worker_id:
            return "assigned"
        return "open" if task.published else "unpublished"
    return task.status.value


def _proofreading_done(db, task: Assignment) -> bool:
    return db.scalar(select(Assignment.id).where(
        Assignment.order_id == task.order_id, Assignment.role == AssignmentRole.PROOFREADER,
        Assignment.status == S.SUBMITTED_QA).limit(1)) is not None


def _blocker(db, task: Assignment, target: str) -> str | None:
    """Why the task can't move to this status now, or None."""
    now = current(task)
    proofreading = task.role == AssignmentRole.PROOFREADER
    if now == "completed":
        return "work is finished and paid"
    if now == "declined":
        return "task was declined"
    if target == "open":
        return None if task.status in tasks.MOVABLE else "already submitted"
    if now in ("open", "unpublished"):
        return "assign an expert first"
    if target == "assigned":
        return None if now == "in_progress" else "already submitted"
    if target == "in_progress":
        return "use Returned" if now == "submitted_qa" else None
    if target == "submitted_qa":
        if proofreading:
            return "the proofreader submits it"
        return None if now in ("in_progress", "returned") else "not started"
    if now != "submitted_qa":
        return "not submitted yet"
    if target == "returned":
        return "return the proofreading task" if not proofreading and _proofreading_done(db, task) else None
    return None if proofreading else "completes after proofreading"


def choices(db, task: Assignment) -> dict:
    now = current(task)
    return {"current": now, "options": [
        {"value": value, "label": label, "blocked": None if value == now else _blocker(db, task, value)}
        for value, label in LABELS.items()
    ]}


def change(db, admin, task_id, target: str) -> Assignment:
    task = assignments_repo.get_task(db, task_id, lock=True)
    if task is None:
        raise NotFound("Task not found")
    before = current(task)
    if target == before:
        return task
    if reason := _blocker(db, task, target):
        raise Conflict(f"Can't change to {LABELS[target]}: {reason}", code="STATUS_NOT_ALLOWED")
    if target == "open":
        return tasks.open_task(db, admin, task_id)
    if target == "submitted_qa":
        # The same checks the worker's own Submit button runs.
        assignments.submit(db, admin, task_id, True, include_timestamps=bool(task.order.timestamps_required))
        return task
    if target == "completed" or (target == "returned" and task.role == AssignmentRole.PROOFREADER):
        return tasks.finalize_proofreading(db, admin, task_id, approve=target == "completed")

    if target == "returned":
        orchestration.transition(task.order, OrderStatus.REWORK_REQUIRED)
        task.status = S.RETURNED
        audit.record(db, actor_id=admin.id, action="task.returned", entity_type="assignment", entity_id=task.id)
    elif target == "assigned":
        task.status, task.accepted_at = S.OFFERED, None
    else:
        if before == "assigned":
            _start(db, task)
        task.status = S.IN_PROGRESS
    audit.record(db, actor_id=admin.id, action="task.status_changed", entity_type="assignment", entity_id=task.id,
                 meta={"from": before, "to": target})
    db.commit()
    return task


def _start(db, task: Assignment) -> None:
    """Start the work for the assigned worker, with the checks their Start button makes."""
    from app.services.intake import require_payment, require_recordings
    from app.services.scoping import is_scoping

    require_payment(db, task.order)
    require_recordings(db, task.order)
    worker = task.worker
    reasons = eligibility.check(db, worker=worker, profile=worker.worker_profile, order=task.order, role=task.role)
    if reasons:
        raise EligibilityError(reasons)
    task.accepted_at = datetime.now(UTC)
    if task.order.status == OrderStatus.ASSIGNED and (
        task.role == AssignmentRole.TRANSCRIBER or is_scoping(db, task.order_id)
    ):
        orchestration.transition(task.order, OrderStatus.DRAFT_IN_PROGRESS)
