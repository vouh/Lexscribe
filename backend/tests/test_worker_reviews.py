"""Admin star reviews of workers, and the assessment builder."""

from sqlalchemy import select

from app.models import AuditLog
from app.models.enums import UserRole
from tests.conftest import make_worker, token_for


def call(client, user, method, path, **kw):
    return client.request(method, "/api/v1" + path, headers=token_for(user), **kw)


def test_admins_review_workers_with_stars(client, db):
    admin, worker = make_worker(db, role=UserRole.ADMIN), make_worker(db)
    customer = make_worker(db, role=UserRole.CLIENT)
    path = f"/admin/workers/{worker.id}/reviews"
    assert call(client, worker, "POST", path, json={"stars": 5}).status_code == 403
    assert call(client, worker, "GET", "/admin/worker-reviews").status_code == 403
    assert call(client, admin, "POST", path, json={"stars": 6}).status_code == 422
    assert call(client, admin, "POST", f"/admin/workers/{customer.id}/reviews", json={"stars": 3}).status_code == 404
    for stars, comment in ((5, " Careful work "), (2, "")):
        assert call(client, admin, "POST", path, json={"stars": stars, "comment": comment}).status_code == 201
    rows = call(client, admin, "GET", "/admin/worker-reviews").json()
    assert [r["id"] for r in rows] == [str(worker.id)]
    assert rows[0]["average"] == 3.5 and {r["comment"] for r in rows[0]["reviews"]} == {"Careful work", ""}
    low = next(r for r in rows[0]["reviews"] if r["stars"] == 2)
    assert call(client, admin, "DELETE", f"/admin/worker-reviews/{low['id']}").status_code == 200
    assert call(client, admin, "GET", "/admin/worker-reviews").json()[0]["average"] == 5
    assert db.scalar(select(AuditLog.id).where(AuditLog.action == "worker.rating_removed"))


def test_assessment_builder_saves_edits_order_and_protects_live_tests(client, db):
    admin, worker = make_worker(db, role=UserRole.ADMIN), make_worker(db)
    settings = {"title": "UFM basics", "category": "training", "passing_score_pct": 60, "is_active": False}
    made = call(client, admin, "POST", "/admin/assessments", json=settings).json()
    path = f"/admin/assessments/{made['id']}"
    options = [{"key": "A", "label": "25"}, {"key": "B", "label": "30"}]
    ask = lambda prompt, marks, **kw: {"prompt": prompt, "options": options, "correct_option_key": "A", "marks": marks, **kw}
    save = lambda questions, **kw: call(client, admin, "PUT", path + "/builder", json={**settings, **kw, "questions": questions})
    assert call(client, worker, "PUT", path + "/builder", json={**settings, "questions": []}).status_code == 403
    assert save([ask("Lines?", 50, correct_option_key="C")]).status_code == 422
    assert save([ask("Lines?", 50, options=options[:1])]).status_code == 422
    assert save([ask("Lines?", 60), ask("Box?", 30)]).json()["marks_total"] == 90
    assert call(client, admin, "PATCH", path, json={**settings, "is_active": True}).json()["code"] == "marks_total"
    first, second = call(client, admin, "GET", path + "/questions").json()
    # Reorder, edit and replace in one save.
    done = save([ask("Box needed?", 40, id=second["id"]), ask("Margins?", 60)], title="UFM basics 2")
    assert done.status_code == 200 and done.json()["title"] == "UFM basics 2" and done.json()["marks_total"] == 100
    questions = call(client, admin, "GET", path + "/questions").json()
    assert [q["prompt"] for q in questions] == ["Box needed?", "Margins?"] and questions[0]["id"] == second["id"]
    assert save([ask("Gone", 100, id=first["id"])]).json()["code"] == "QUESTIONS_CHANGED"
    assert call(client, admin, "PATCH", path, json={**settings, "is_active": True}).json()["is_active"]
    assert save([ask("Late change", 100)]).json()["code"] == "ASSESSMENT_ACTIVE"
    result = call(client, worker, "POST", f"/worker/assessments/{made['id']}/submit",
                  json={"answers": {questions[0]["id"]: "A", questions[1]["id"]: "B"}})  # fmt: skip
    assert result.json()["score_pct"] == 40 and not result.json()["passed"]
