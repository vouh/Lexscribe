"""Skill badges are admin-controlled and never replace measured review scores."""
from datetime import UTC, datetime, timedelta

from app.models.enums import AssignmentStatus, UserRole
from app.services import analytics, reviews
from tests.conftest import make_assignment, make_order, make_worker, token_for


def test_badge_assignment_is_saved_visible_and_reversible(client, db):
    admin, worker = make_worker(db, role=UserRole.SUPER_ADMIN), make_worker(db)
    url = f"/api/v1/admin/workers/{worker.id}/quality-tier"
    initial = reviews.quality_for(db, worker)
    for tier in ["provisional", "C", "B", "A", "S", None]:
        response = client.put(url, headers=token_for(admin), json={"tier": tier})
        assert response.status_code == 200, response.text
        assert response.json()["assigned_tier"] == tier
        assert response.json()["index"] == initial.index
        assert response.json()["tier"] == initial.tier
        assert response.json()["scored_jobs"] == initial.scored_jobs
        profile = client.get("/api/v1/worker/profile", headers=token_for(worker))
        assert profile.status_code == 200, profile.text
        assert profile.json()["quality"]["assigned_tier"] == tier
    assert client.put(url, headers=token_for(admin), json={"tier": "invented"}).status_code == 422
    assert client.put(url, headers=token_for(worker), json={"tier": "S"}).status_code == 403


def test_analytics_filters_active_tasks_and_keeps_unscored_quality_empty(db):
    worker = make_worker(db)
    order = make_order(db)
    task = make_assignment(db, worker, order, status=AssignmentStatus.IN_PROGRESS)
    task.created_at = datetime.now(UTC) - timedelta(days=60)
    task.due_at = datetime.now(UTC) - timedelta(days=30)
    db.commit()
    result, _ = analytics.analyse(db, area="all", window=timedelta(days=7))
    assert result["workers"] == []
    assert not {"late", "free"} & {f["id"] for f in result["findings"]}
    metrics = {m["key"]: m["value"] for m in result["metrics"]}
    assert metrics["score"] is None and metrics["tasks"] == 0
    task.created_at = datetime.now(UTC)
    db.commit()
    result, _ = analytics.analyse(db, area="all", window=timedelta(days=7))
    assert result["workers"][0]["working"] == 1
    assert result["workers"][0]["late"] == 1
    assert result["workers"][0]["score"] is None


def test_assigned_badge_keeps_calculated_skill_and_score(db, monkeypatch):
    worker = make_worker(db)
    monkeypatch.setattr(reviews.reviews_repo, "recent_scores", lambda *_: [91, 92, 93])
    worker.worker_profile.quality_tier_override = "S"
    quality = reviews.quality_for(db, worker)
    assert (quality.index, quality.scored_jobs, quality.tier, quality.assigned_tier) == (92, 3, "A", "S")
    worker.worker_profile.quality_tier_override = None
    assert reviews.quality_for(db, worker).assigned_tier is None
    assert reviews.quality_for(db, worker).tier == "A"
