"""Admin-only rankings use saved evidence, never placeholder scores."""

import uuid
from datetime import UTC, datetime

from app.models import QaReview, WorkerRating
from app.models.assessments import McqResult
from app.models.enums import QaOutcome, UserRole
from tests.conftest import make_assignment, make_order, make_worker, token_for


def assessment(db, worker, score, *, kind="mcq", status="graded"):
    db.add(McqResult(worker_id=worker.id, source_id=uuid.uuid4(), title_snapshot="Rank test",
                     score_pct=score, status=status, assessment_type=kind, completed_at=datetime.now(UTC)))


def board(client, admin):
    response = client.get("/api/v1/admin/leaderboard", headers=token_for(admin))
    assert response.status_code == 200, response.text
    return response.json()


def test_rankings_include_assessments_admin_reviews_and_qa(client, db):
    admin = make_worker(db, role=UserRole.SUPER_ADMIN)
    worker = make_worker(db)
    assessment(db, worker, 90, kind="mcq")
    assessment(db, worker, 70, kind="audio")
    assessment(db, worker, 80, kind="written")
    assessment(db, worker, 0, status="pending_review")
    task = make_assignment(db, worker, make_order(db))
    db.add(QaReview(assignment_id=task.id, reviewer_id=admin.id, rubric_version="test",
                    score=90, outcome=QaOutcome.PASS))
    rating = WorkerRating(worker_id=worker.id, rated_by=admin.id, stars=4, comment="Good work")
    db.add(rating)
    make_worker(db)  # No evidence: must not receive an invented score or rank.
    db.commit()
    rows = board(client, admin)
    assert len(rows) == 1
    row = rows[0]
    assert row["worker_id"] == str(worker.id) and row["rank"] == 1
    assert row["assessment_score"] == 80 and row["qa_index"] == 90
    assert row["review_stars"] == 4 and row["review_score"] == 85
    assert row["composite"] == 83  # 40% of 80 + 60% of 85.
    rating.stars = 5
    db.commit()
    assert board(client, admin)[0]["composite"] == 89
    db.delete(rating)
    db.commit()
    assert board(client, admin)[0]["composite"] == 86


def test_ties_zero_scores_and_partial_evidence(client, db):
    admin = make_worker(db, role=UserRole.SUPER_ADMIN)
    one, two, zero = make_worker(db), make_worker(db), make_worker(db)
    assessment(db, one, 80)
    db.add(WorkerRating(worker_id=two.id, rated_by=admin.id, stars=4, comment=""))
    assessment(db, zero, 0)
    db.commit()
    rows = {row["worker_id"]: row for row in board(client, admin)}
    assert rows[str(one.id)]["rank"] == rows[str(two.id)]["rank"] == 1
    assert rows[str(zero.id)]["rank"] == 3 and rows[str(zero.id)]["composite"] == 0


def test_workers_cannot_access_rankings(client, db):
    worker = make_worker(db)
    headers = token_for(worker)
    assert client.get("/api/v1/admin/leaderboard", headers=headers).status_code == 403
    assert client.get("/api/v1/worker/leaderboard", headers=headers).status_code == 404
    assert client.get("/api/v1/worker/leaderboard/me", headers=headers).status_code == 404


def test_blockers_do_not_count_as_tasks(client, db):
    worker = make_worker(db, eligible=False)
    response = client.get("/api/v1/worker/overview", headers=token_for(worker))
    assert response.status_code == 200
    assert response.json()["blockers"]
    assert response.json()["active_jobs"] == 0
    assert response.json()["assignments"] == []
