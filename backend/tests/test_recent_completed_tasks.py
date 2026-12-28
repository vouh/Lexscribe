"""The dashboard history is the worker's five latest completed jobs, not the task board."""

from datetime import UTC, datetime, timedelta

import pytest

from app.models.enums import AssignmentStatus, UserRole
from tests.conftest import make_assignment, make_order, make_worker, token_for


@pytest.mark.parametrize("role", [UserRole.TRANSCRIBER, UserRole.SUPER_ADMIN])
def test_overview_latest_five_completed_are_owned_and_completion_ordered(client, db, role):
    worker, other = make_worker(db, role=role), make_worker(db)
    now = datetime.now(UTC)
    finished = []
    for i in range(7):
        task = make_assignment(db, worker, make_order(db), status=AssignmentStatus.COMPLETED)
        task.completed_at = now - timedelta(days=i)
        task.due_at = now + timedelta(days=i)  # Due-date order deliberately differs.
        finished.append(task)
    make_assignment(db, worker, make_order(db), status=AssignmentStatus.IN_PROGRESS)
    make_assignment(db, worker, make_order(db), status=AssignmentStatus.SUBMITTED_QA)
    hidden = make_assignment(db, worker, make_order(db), status=AssignmentStatus.COMPLETED)
    hidden.published, hidden.completed_at = False, now + timedelta(days=1)
    theirs = make_assignment(db, other, make_order(db), status=AssignmentStatus.COMPLETED)
    theirs.completed_at = now + timedelta(days=1)
    db.commit()

    response = client.get("/api/v1/worker/overview", headers=token_for(worker))
    assert response.status_code == 200, response.text
    recent = response.json()["recent_completed_tasks"]
    assert [task["id"] for task in recent] == [str(task.id) for task in finished[:5]]
    assert all(task["status"] == "completed" and task["completed_at"] for task in recent)


def test_overview_returns_empty_completed_history_until_work_is_completed(client, db):
    worker = make_worker(db)
    make_assignment(db, worker, make_order(db), status=AssignmentStatus.IN_PROGRESS)
    response = client.get("/api/v1/worker/overview", headers=token_for(worker))
    assert response.status_code == 200
    assert response.json()["recent_completed_tasks"] == []
    assert response.json()["active_jobs"] == 1
