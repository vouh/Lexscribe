"""Task review queue, real quality results and admin-only access."""

from datetime import UTC, datetime

from app.models import FormatReport, QaReview
from app.models.enums import AssignmentRole, AssignmentStatus, QaOutcome, UserRole
from app.services.redaction_workflow import current_hash
from tests.conftest import make_assignment, make_order, make_segments, make_worker, token_for


def test_task_queue_contains_submissions_and_current_quality(client, db):
    admin = make_worker(db, role=UserRole.ADMIN)
    worker = make_worker(db)
    proofreader = make_worker(db, role=UserRole.PROOFREADER)
    order = make_order(db, matter_name="Quality test")
    segments = make_segments(db, order, [("A submitted transcript.", 0.99)])
    transcription = make_assignment(db, worker, order, status=AssignmentStatus.SUBMITTED_QA)
    proofreading = make_assignment(db, proofreader, order, role=AssignmentRole.PROOFREADER, status=AssignmentStatus.SUBMITTED_QA)
    transcription.submitted_at = proofreading.submitted_at = datetime.now(UTC)
    checksum = current_hash(db, order)
    db.add(QaReview(assignment_id=transcription.id, reviewer_id=proofreader.id, rubric_version="test",
                    accuracy=92, formatting=94, verification=95, first_pass=90, score=93,
                    outcome=QaOutcome.PASS, error_categories={"terminology": 1}, critical_errors=0,
                    notes="Reviewed against audio", source_hash=checksum))
    db.add(FormatReport(order_id=order.id, worker_id=proofreader.id, result={"ok": True, "issues": []}, source_hash=checksum))
    make_assignment(db, worker, make_order(db), status=AssignmentStatus.IN_PROGRESS)
    db.commit()
    response = client.get("/api/v1/admin/qa-tasks", headers=token_for(admin))
    assert response.status_code == 200, response.text
    rows = {row["id"]: row for row in response.json()}
    assert len(rows) == 2
    assert rows[str(transcription.id)]["can_finalize"] is False
    final = rows[str(proofreading.id)]
    assert final["name"] == "Quality test" and final["worker"] == proofreader.full_name
    assert final["quality"]["score"] == 93 and final["quality"]["current"] is True
    assert final["format_check"]["ok"] is True and final["format_check"]["current"] is True
    assert final["can_finalize"] is True
    detail = client.get(f"/api/v1/admin/qa-tasks/{proofreading.id}", headers=token_for(admin))
    assert detail.status_code == 200, detail.text
    assert detail.json()["workspace"]["segments"][0]["text"] == "A submitted transcript."
    segments[0].text = "An edited transcript."
    segments[0].flagged = True
    db.commit()
    stale = client.get("/api/v1/admin/qa-tasks", headers=token_for(admin)).json()
    assert all(not row["quality"]["current"] and not row["format_check"]["current"] for row in stale)
    assert all(row["flags"] == 1 for row in stale)


def test_queue_does_not_invent_scores_and_is_admin_only(client, db):
    admin, worker = make_worker(db, role=UserRole.ADMIN), make_worker(db)
    order = make_order(db)
    submitted = make_assignment(db, worker, order, status=AssignmentStatus.SUBMITTED_QA)
    active = make_assignment(db, worker, make_order(db), status=AssignmentStatus.IN_PROGRESS)
    row = client.get("/api/v1/admin/qa-tasks", headers=token_for(admin)).json()[0]
    assert row["id"] == str(submitted.id) and row["quality"] is None and row["format_check"] is None
    assert client.get("/api/v1/admin/qa-tasks", headers=token_for(worker)).status_code == 403
    assert client.get(f"/api/v1/admin/qa-tasks/{submitted.id}", headers=token_for(worker)).status_code == 403
    assert client.get("/api/v1/admin/qa-tasks").status_code == 401
    assert client.get(f"/api/v1/admin/qa-tasks/{active.id}", headers=token_for(admin)).status_code == 404
    assert client.post(f"/api/v1/admin/tasks/{submitted.id}/finalize", headers=token_for(admin),
                       json={"approve": True}).status_code == 409
