import uuid
from datetime import UTC, datetime, timedelta

from sqlalchemy import select

from app.models import Assignment, Notification, QaReview, TaskClaim
from app.models.enums import AssignmentRole, AssignmentStatus, OrderStatus, QaOutcome, UserRole
from app.models.production import Quote
from tests.conftest import make_assignment, make_order, make_worker, token_for

URL = "/api/v1/admin/tasks"


def remove(client, admin, *tasks):
    return client.post(f"{URL}/delete", json={"ids": [str(t.id) for t in tasks]}, headers=token_for(admin))


def test_delete_returns_the_order_and_tells_the_worker(client, db):
    admin, worker = make_worker(db, role=UserRole.ADMIN), make_worker(db)
    started = make_assignment(db, worker, make_order(db, status=OrderStatus.DRAFT_IN_PROGRESS), status=AssignmentStatus.IN_PROGRESS)
    claimed = make_assignment(db, worker, make_order(db, status=OrderStatus.ASSIGNED), status=AssignmentStatus.WAITING_APPROVAL)
    claimed.worker_id = None
    db.add(TaskClaim(assignment_id=claimed.id, worker_id=worker.id, claimed_at=datetime.now(UTC)))
    db.commit()
    orders = [started.order, claimed.order]
    assert remove(client, worker, started).status_code == 403
    assert remove(client, admin, started, claimed).json() == {"deleted": 2}
    assert not db.scalars(select(Assignment)).all() and not db.scalars(select(TaskClaim)).all()
    assert [o.status for o in orders] == [OrderStatus.ELIGIBILITY_CHECK] * 2
    notes = {n.kind: n.href for n in db.scalars(select(Notification).where(Notification.user_id == worker.id))}
    assert notes == {"task_withdrawn": "/worker/tasks", "claim_rejected": "/worker/tasks"}


def test_finished_work_stays_and_a_mixed_selection_deletes_nothing(client, db):
    admin, worker = make_worker(db, role=UserRole.ADMIN), make_worker(db)
    fresh = make_assignment(db, worker, make_order(db, status=OrderStatus.ASSIGNED))
    finished = make_assignment(db, worker, make_order(db, status=OrderStatus.DELIVERED), status=AssignmentStatus.COMPLETED)
    review = make_assignment(db, worker, make_order(db, status=OrderStatus.INDEPENDENT_QA), role=AssignmentRole.PROOFREADER)
    scored = make_assignment(db, worker, make_order(db, status=OrderStatus.DELIVERED), status=AssignmentStatus.RETURNED)
    db.add(QaReview(assignment_id=scored.id, reviewer_id=admin.id, rubric_version="1", outcome=QaOutcome.REWORK_REQUIRED))
    db.commit()
    for kept in (finished, review, scored):
        answer = remove(client, admin, fresh, kept)
        assert answer.status_code == 409 and kept.order.reference in answer.json()["detail"]
    assert len(db.scalars(select(Assignment)).all()) == 4
    assert client.post(f"{URL}/delete", json={"ids": [str(uuid.uuid4())]}, headers=token_for(admin)).status_code == 404
    assert client.post(f"{URL}/delete", json={"ids": []}, headers=token_for(admin)).status_code == 422


def test_edit_changes_worker_pay_but_never_the_client_price(client, db):
    admin, worker = make_worker(db, role=UserRole.ADMIN), make_worker(db)
    task = make_assignment(db, worker, make_order(db, status=OrderStatus.DRAFT_IN_PROGRESS), status=AssignmentStatus.IN_PROGRESS)
    db.add(Quote(order_id=task.order_id, amount=150, breakdown={"reviewed": True}, payment_status="paid",
                 expires_at=datetime.now(UTC) + timedelta(days=1)))
    db.commit()
    due = (datetime.now(UTC) + timedelta(days=5)).isoformat()
    body = {"estimated_pay": "60.00", "due_at": due, "order": {"matter_name": "New name", "delivery_tier": "rush"}}
    assert client.patch(f"{URL}/{task.id}", json=body, headers=token_for(worker)).status_code == 403
    saved = client.patch(f"{URL}/{task.id}", json=body, headers=token_for(admin))
    assert saved.status_code == 200, saved.text
    row = saved.json()
    assert (row["estimated_pay"], row["order"]["matter_name"], row["order"]["delivery_tier"]) == (60, "New name", "rush")
    assert row["client_price"] == {"amount": "150.00", "currency": "USD"} and row["payment_status"] == "paid"
    seen = client.get("/api/v1/worker/tasks", headers=token_for(worker))
    assert seen.json()[0]["estimated_pay"] == 60 and "150" not in seen.text and "client_price" not in seen.text
    [note] = db.scalars(select(Notification).where(Notification.user_id == worker.id))
    assert "60.00 USD" in note.body

    past = {"due_at": (datetime.now(UTC) - timedelta(days=1)).isoformat()}
    assert client.patch(f"{URL}/{task.id}", json=past, headers=token_for(admin)).status_code == 400
    db.rollback()
    task.status = AssignmentStatus.COMPLETED
    db.commit()
    assert client.patch(f"{URL}/{task.id}", json={"estimated_pay": "1"}, headers=token_for(admin)).status_code == 409
    # Sending the same pay back with another change is fine.
    ok = client.patch(f"{URL}/{task.id}", json={"estimated_pay": "60.00", "order": {"matter_name": "Again"}}, headers=token_for(admin))
    assert ok.status_code == 200


def test_history_says_which_tasks_can_be_deleted(client, db):
    admin, worker = make_worker(db, role=UserRole.ADMIN), make_worker(db)
    started = make_assignment(db, worker, make_order(db, status=OrderStatus.DRAFT_IN_PROGRESS), status=AssignmentStatus.IN_PROGRESS)
    finished = make_assignment(db, worker, make_order(db, status=OrderStatus.DELIVERED), status=AssignmentStatus.COMPLETED)
    listed = lambda: {r["id"]: r["delete_blocker"] for r in client.get("/api/v1/admin/work-history", headers=token_for(admin)).json()}  # noqa: E731
    assert listed() == {str(started.id): None, str(finished.id): "The work was already submitted"}
    assert remove(client, admin, started).status_code == 200
    assert list(listed()) == [str(finished.id)]
