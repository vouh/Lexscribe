"""A compulsory assessment stops work until the worker passes it."""

from app.models.enums import AssignmentStatus, UserRole
from tests.conftest import make_assignment, make_order, make_segments, make_worker, token_for


def call(client, user, method, path, body=None, status=200):
    response = client.request(method, "/api/v1" + path, json=body, headers=token_for(user))
    assert response.status_code == status, response.text
    return response.json()


def build(client, admin, **settings):
    body = {"title": "UFM rules", "category": "training", "passing_score_pct": 60,
            "allow_retakes": True, "max_attempts": 2, **settings}
    row = call(client, admin, "POST", "/admin/assessments", body, status=201)
    options = [{"key": "A", "label": "Right"}, {"key": "B", "label": "Wrong"}]
    questions = [{"prompt": f"Q{n}", "marks": 50, "options": options, "correct_option_key": "A"} for n in (1, 2)]
    call(client, admin, "PUT", f"/admin/assessments/{row['id']}/builder", {**body, "is_active": True, "questions": questions})
    return row["id"], {**body, "is_active": True}


def take(client, worker, sid, *answers):
    questions = call(client, worker, "GET", f"/worker/assessments/{sid}/take")
    return call(client, worker, "POST", f"/worker/assessments/{sid}/submit",
                {"answers": {q["id"]: a for q, a in zip(questions, answers, strict=True)}}, status=201)


def test_work_is_blocked_until_the_pass_mark_is_reached(client, db):
    admin, worker = make_worker(db, role=UserRole.ADMIN), make_worker(db)
    order = make_order(db)
    make_segments(db, order, [("Saved text.", 0.99)])
    started = make_assignment(db, worker, order, status=AssignmentStatus.IN_PROGRESS)
    offered = make_assignment(db, worker, make_order(db), status=AssignmentStatus.OFFERED)
    finished = make_assignment(db, worker, make_order(db), status=AssignmentStatus.COMPLETED)
    db.commit()
    sid, settings = build(client, admin, is_compulsory=True)

    assert any("UFM rules" in reason for reason in call(client, worker, "GET", "/worker/overview")["blockers"])
    assert call(client, worker, "GET", "/worker/assessments/available")[0]["is_compulsory"] is True
    for method, path in (("POST", f"/worker/assignments/{offered.id}/accept"), ("GET", f"/worker/assignments/{started.id}/workspace")):
        refused = call(client, worker, method, path, status=422)
        assert refused["code"] == "NOT_ELIGIBLE" and "pass mark 60%" in refused["detail"]
    call(client, worker, "GET", f"/worker/assignments/{finished.id}/workspace")  # finished work can still be read

    assert take(client, worker, sid, "A", "B")["passed"] is False  # 50% is under the 60% pass mark
    call(client, worker, "GET", f"/worker/assignments/{started.id}/workspace", status=422)
    assert take(client, worker, sid, "A", "A")["passed"] is True
    assert call(client, worker, "GET", "/worker/overview")["blockers"] == []
    call(client, worker, "GET", f"/worker/assignments/{started.id}/workspace")
    call(client, worker, "POST", f"/worker/assignments/{offered.id}/accept")


def test_only_active_compulsory_assessments_block_and_admin_can_switch_it(client, db):
    admin, worker = make_worker(db, role=UserRole.ADMIN), make_worker(db)
    blockers = lambda: call(client, worker, "GET", "/worker/overview")["blockers"]  # noqa: E731
    sid, settings = build(client, admin, max_attempts=1, allow_retakes=False)
    assert blockers() == []
    assert call(client, admin, "PATCH", f"/admin/assessments/{sid}", {**settings, "is_compulsory": True})["is_compulsory"]
    # A caller that leaves the setting out does not switch it off.
    assert call(client, admin, "PATCH", f"/admin/assessments/{sid}", settings)["is_compulsory"]
    assert take(client, worker, sid, "B", "B")["passed"] is False
    assert "No attempts left" in blockers()[0]
    call(client, worker, "PATCH", f"/admin/assessments/{sid}", {**settings, "is_compulsory": False}, status=403)
    call(client, admin, "PATCH", f"/admin/assessments/{sid}", {**settings, "is_active": False})
    assert blockers() == []
    call(client, admin, "PATCH", f"/admin/assessments/{sid}", {**settings, "is_compulsory": False})
    assert blockers() == []
