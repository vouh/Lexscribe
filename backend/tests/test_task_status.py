"""An admin changes a task's status from its details page. Each change runs the real step."""

from sqlalchemy import select

from app.models import Assignment, Notification
from app.models.enums import AssignmentRole, AssignmentStatus, OrderStatus, UserRole
from tests.conftest import make_assignment, make_order, make_segments, make_worker, token_for


def put(client, user, task, status, expect=200):
    answer = client.put(f"/api/v1/admin/tasks/{task.id}/status", json={"status": status}, headers=token_for(user))
    assert answer.status_code == expect, answer.text
    return answer.json()


def test_start_pause_and_reopen_a_task(client, db):
    admin, worker = make_worker(db, role=UserRole.ADMIN), make_worker(db)
    order = make_order(db)
    task = make_assignment(db, worker, order)
    details = client.get(f"/api/v1/admin/tasks/{task.id}/details", headers=token_for(admin)).json()
    options = {o["value"]: o["blocked"] for o in details["status"]["options"]}
    assert details["status"]["current"] == "assigned"
    assert options["in_progress"] is None and options["completed"]

    put(client, admin, task, "in_progress")
    db.refresh(task), db.refresh(order)
    assert task.status == AssignmentStatus.IN_PROGRESS and task.accepted_at
    assert order.status == OrderStatus.DRAFT_IN_PROGRESS

    put(client, admin, task, "assigned")
    db.refresh(task)
    assert task.status == AssignmentStatus.OFFERED and task.worker_id == worker.id and task.accepted_at is None

    put(client, admin, task, "open")
    db.refresh(task)
    assert task.worker_id is None and task.published
    put(client, admin, task, "in_progress", expect=409)
    put(client, worker, task, "open", expect=403)
    put(client, admin, task, "nonsense", expect=422)


def test_return_submitted_transcript(client, db):
    admin, worker, checker = make_worker(db, role=UserRole.ADMIN), make_worker(db), make_worker(db)
    order = make_order(db, status=OrderStatus.INDEPENDENT_QA)
    task = make_assignment(db, worker, order, status=AssignmentStatus.SUBMITTED_QA)
    proof = make_assignment(db, checker, order, role=AssignmentRole.PROOFREADER, status=AssignmentStatus.SUBMITTED_QA)
    put(client, admin, task, "completed", expect=409)
    put(client, admin, task, "returned", expect=409)  # proofreading is finished: that task is the one to return

    proof.status = AssignmentStatus.IN_PROGRESS
    db.commit()
    put(client, admin, task, "returned")
    db.refresh(task), db.refresh(order)
    assert task.status == AssignmentStatus.RETURNED and order.status == OrderStatus.REWORK_REQUIRED
    assert db.scalar(select(Notification.kind).where(Notification.user_id == worker.id)) == "rework_required"


def test_sending_to_qa_keeps_the_worker_checks(client, db):
    admin, worker = make_worker(db, role=UserRole.ADMIN), make_worker(db)
    order = make_order(db, status=OrderStatus.DRAFT_IN_PROGRESS)
    task = make_assignment(db, worker, order, status=AssignmentStatus.IN_PROGRESS)
    put(client, admin, task, "submitted_qa", expect=400)
    make_segments(db, order, [("Not checked yet", None)])
    assert "need verification" in put(client, admin, task, "submitted_qa", expect=400)["detail"]
    db.refresh(task)
    assert task.status == AssignmentStatus.IN_PROGRESS


def test_proofreading_returned_and_completed_is_final(client, db):
    admin, worker = make_worker(db, role=UserRole.ADMIN), make_worker(db)
    order = make_order(db, status=OrderStatus.INDEPENDENT_QA)
    make_assignment(db, make_worker(db), order, status=AssignmentStatus.SUBMITTED_QA)
    task = make_assignment(db, worker, order, role=AssignmentRole.PROOFREADER, status=AssignmentStatus.SUBMITTED_QA)
    put(client, admin, task, "returned")
    db.refresh(task)
    assert task.status == AssignmentStatus.RETURNED
    done = db.scalar(select(Assignment).where(Assignment.id == task.id))
    done.status = AssignmentStatus.COMPLETED
    db.commit()
    for status in ("open", "assigned", "in_progress", "submitted_qa", "returned"):
        put(client, admin, task, status, expect=409)
