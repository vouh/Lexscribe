"""Admins with worker profiles can receive offers; readiness still gates starting work."""

from datetime import UTC, datetime

import pytest

from app.models import WorkerProfile
from app.models.enums import UserRole
from tests.conftest import make_assignment, make_order, make_worker, token_for


@pytest.mark.parametrize("role", [UserRole.ADMIN, UserRole.SUPER_ADMIN])
def test_admin_with_worker_profile_is_assignable_and_sees_the_offer(client, db, role):
    manager, recipient, original = make_worker(db, role=UserRole.ADMIN), make_worker(db, role=role), make_worker(db)
    recipient.worker_profile.last_assessment_passed_at = None
    task = make_assignment(db, original, make_order(db))
    db.commit()
    people = client.get(f"/api/v1/admin/tasks/{task.id}/people", headers=token_for(manager)).json()
    candidate = next(row for row in people["workers"] if row["id"] == str(recipient.id))
    assert candidate["blockers"] == [] and candidate["role"] == role.value
    result = client.post(f"/api/v1/admin/tasks/{task.id}/assign", json={"worker_id": str(recipient.id)}, headers=token_for(manager))
    assert result.status_code == 200, result.text
    session = client.get("/api/v1/public/session", headers=token_for(recipient)).json()
    assert session["super_admin"] or "worker:self" in session["permissions"]
    assert str(task.id) in {row["id"] for row in client.get("/api/v1/worker/tasks", headers=token_for(recipient)).json()}
    blocked = client.post(f"/api/v1/worker/assignments/{task.id}/accept", headers=token_for(recipient))
    assert blocked.status_code == 422 and "pre-shift" in blocked.text
    db.refresh(recipient.worker_profile)
    assert recipient.worker_profile.last_assessment_passed_at is None
    recipient.worker_profile.last_assessment_passed_at = datetime.now(UTC)
    db.commit()
    started = client.post(f"/api/v1/worker/assignments/{task.id}/accept", headers=token_for(recipient))
    assert started.status_code == 200, started.text


def test_admin_without_worker_profile_and_client_cannot_receive_worker_assignments(client, db):
    manager = make_worker(db, role=UserRole.ADMIN)
    unqualified = make_worker(db, role=UserRole.ADMIN)
    db.delete(db.get(WorkerProfile, unqualified.id))
    customer = make_worker(db, role=UserRole.CLIENT)
    task = make_assignment(db, make_worker(db), make_order(db))
    db.commit()
    people = client.get(f"/api/v1/admin/tasks/{task.id}/people", headers=token_for(manager)).json()
    assert str(unqualified.id) not in {row["id"] for row in people["workers"]}
    for user in [unqualified, customer]:
        result = client.post(f"/api/v1/admin/tasks/{task.id}/assign", json={"worker_id": str(user.id)}, headers=token_for(manager))
        assert result.status_code == 404, result.text
    assert client.get("/api/v1/worker/tasks", headers=token_for(unqualified)).status_code == 403


def test_scheduling_does_not_skip_identity_confidentiality_or_clearance(client, db):
    manager = make_worker(db, role=UserRole.ADMIN)
    unfit = make_worker(db, eligible=False)
    task = make_assignment(db, make_worker(db), make_order(db))
    result = client.post(f"/api/v1/admin/tasks/{task.id}/assign", json={"worker_id": str(unfit.id)}, headers=token_for(manager))
    assert result.status_code == 422
    assert "confidentiality" in result.text and "verified" in result.text
