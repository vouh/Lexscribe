from sqlalchemy import select

from app.models import AuditLog, SegmentCorrection, SensitiveIndex, SensitiveTag
from app.models.enums import AssignmentRole, AssignmentStatus, ClearanceLevel, OrderStatus, UserRole

from .conftest import make_assignment, make_order, make_segments, make_worker, token_for


def test_requires_sign_in(client):
    assert client.get("/api/v1/worker/assignments").status_code == 401


def test_client_role_is_rejected(client, db):
    w = make_worker(db, role=UserRole.CLIENT)
    assert client.get("/api/v1/worker/assignments", headers=token_for(w)).status_code == 403


def test_queue_is_scoped_to_the_worker(client, db):
    me, other = make_worker(db), make_worker(db)
    order = make_order(db)
    mine = make_assignment(db, me, order)
    make_assignment(db, other, make_order(db))

    rows = client.get("/api/v1/worker/assignments", headers=token_for(me)).json()
    assert [r["id"] for r in rows] == [str(mine.id)]
    assert rows[0]["audio_seconds"] == 600
    assert rows[0]["order"]["reference"] == order.reference


def test_other_workers_assignment_is_not_found(client, db):
    me, other = make_worker(db), make_worker(db)
    theirs = make_assignment(db, other, make_order(db))
    r = client.post(f"/api/v1/worker/assignments/{theirs.id}/accept", headers=token_for(me))
    assert r.status_code == 404


def test_accept_moves_order_into_draft(client, db):
    w = make_worker(db)
    order = make_order(db)
    a = make_assignment(db, w, order)
    r = client.post(f"/api/v1/worker/assignments/{a.id}/accept", headers=token_for(w))
    assert r.status_code == 200, r.text
    assert r.json()["status"] == "in_progress"
    db.refresh(order)
    assert order.status == OrderStatus.DRAFT_IN_PROGRESS
    assert db.scalar(select(AuditLog).where(AuditLog.action == "assignment.accepted"))


def test_accept_lists_every_eligibility_gap(client, db):
    w = make_worker(db, eligible=False, clearance_level=ClearanceLevel.STANDARD)
    a = make_assignment(db, w, make_order(db, required_clearance=ClearanceLevel.RESTRICTED))
    r = client.post(f"/api/v1/worker/assignments/{a.id}/accept", headers=token_for(w))
    assert r.status_code == 422
    reasons = r.json()["reasons"]
    assert any("verified" in x for x in reasons)
    assert any("restricted clearance" in x for x in reasons)


def test_certifier_needs_csr(client, db):
    w = make_worker(db, role=UserRole.CERTIFIER)
    a = make_assignment(db, w, make_order(db, certification_required=True), role=AssignmentRole.CERTIFIER)
    r = client.post(f"/api/v1/worker/assignments/{a.id}/accept", headers=token_for(w))
    assert r.status_code == 422
    assert any("CSR" in x for x in r.json()["reasons"])


def test_offer_hides_transcript_until_accepted(client, db):
    w = make_worker(db)
    order = make_order(db)
    make_segments(db, order, [("Hello.", 0.9)])
    a = make_assignment(db, w, order)
    assert client.get(f"/api/v1/worker/assignments/{a.id}/workspace", headers=token_for(w)).status_code == 400


def test_autosave_keeps_correction_history_and_rejects_stale_versions(client, db):
    w = make_worker(db)
    order = make_order(db, status=OrderStatus.DRAFT_IN_PROGRESS)
    make_assignment(db, w, order, status=AssignmentStatus.IN_PROGRESS)
    (seg,) = make_segments(db, order, [("We are on the record", 0.7)])

    r = client.patch(
        f"/api/v1/worker/segments/{seg.id}",
        json={"version": 1, "text": "We're on the record."},
        headers=token_for(w),
    )
    assert r.status_code == 200, r.text
    body = r.json()
    # A text edit sends the segment back to pending: the worker must re-verify it before submit.
    assert body["version"] == 2 and body["review_status"] == "pending"
    history = db.scalars(select(SegmentCorrection)).all()
    assert [(h.previous_text, h.new_text) for h in history] == [("We are on the record", "We're on the record.")]

    stale = client.patch(f"/api/v1/worker/segments/{seg.id}", json={"version": 1, "text": "x"}, headers=token_for(w))
    assert stale.status_code == 409


def test_autosave_rejects_unknown_tag(client, db):
    w = make_worker(db)
    order = make_order(db, status=OrderStatus.DRAFT_IN_PROGRESS)
    make_assignment(db, w, order, status=AssignmentStatus.IN_PROGRESS)
    (seg,) = make_segments(db, order, [("x", 0.9)])
    r = client.patch(
        f"/api/v1/worker/segments/{seg.id}", json={"version": 1, "text": "{{SENS:FOO}} 123"}, headers=token_for(w)
    )
    assert r.status_code == 400


def test_submit_requires_every_segment_checked(client, db):
    w = make_worker(db)
    order = make_order(db, status=OrderStatus.DRAFT_IN_PROGRESS)
    a = make_assignment(db, w, order, status=AssignmentStatus.IN_PROGRESS)
    make_segments(db, order, [("One.", 0.99), ("Two.", 0.5)])
    r = client.post(
        f"/api/v1/worker/assignments/{a.id}/submit", json={"verification_declared": True, "gaps_confirmed": True}, headers=token_for(w)
    )
    assert r.status_code == 400
    assert r.json()["code"] == "UNVERIFIED_SEGMENTS"


def test_submit_harvests_tags_and_moves_to_qa(client, db):
    w = make_worker(db)
    order = make_order(db, status=OrderStatus.DRAFT_IN_PROGRESS)
    a = make_assignment(db, w, order, status=AssignmentStatus.IN_PROGRESS)
    segs = make_segments(
        db, order, [("Date of birth {{SENS:DOB}}March fourth{{/SENS}}.", 0.6), ("Thank you.", 0.99)]
    )
    for s in segs:
        client.patch(f"/api/v1/worker/segments/{s.id}", json={"version": 1, "verified": True}, headers=token_for(w))

    r = client.post(
        f"/api/v1/worker/assignments/{a.id}/submit", json={"verification_declared": True, "gaps_confirmed": True}, headers=token_for(w)
    )
    assert r.status_code == 200, r.text
    assert r.json()["sensitive_tag_count"] == 1
    db.refresh(order)
    assert order.status == OrderStatus.INDEPENDENT_QA
    assert db.scalar(select(SensitiveTag)).tag_type.value == "DOB"
    index = db.get(SensitiveIndex, order.id)
    assert index.is_empty is False and index.entries[0]["segment_index"] == 0


def test_clean_transcript_records_affirmative_empty_index(client, db):
    w = make_worker(db)
    order = make_order(db, status=OrderStatus.DRAFT_IN_PROGRESS)
    a = make_assignment(db, w, order, status=AssignmentStatus.IN_PROGRESS)
    (seg,) = make_segments(db, order, [("Nothing sensitive.", 0.99)])
    client.patch(f"/api/v1/worker/segments/{seg.id}", json={"version": 1, "verified": True}, headers=token_for(w))
    r = client.post(
        f"/api/v1/worker/assignments/{a.id}/submit", json={"verification_declared": True, "gaps_confirmed": True}, headers=token_for(w)
    )
    assert r.json()["sensitive_index_empty"] is True
    assert db.get(SensitiveIndex, order.id).is_empty is True


def _submitted_order(client, db):
    transcriber = make_worker(db)
    order = make_order(db, status=OrderStatus.DRAFT_IN_PROGRESS)
    ta = make_assignment(db, transcriber, order, status=AssignmentStatus.IN_PROGRESS)
    (seg,) = make_segments(db, order, [("Text.", 0.99)])
    client.patch(f"/api/v1/worker/segments/{seg.id}", json={"version": 1, "verified": True}, headers=token_for(transcriber))
    client.post(f"/api/v1/worker/assignments/{ta.id}/submit", json={"verification_declared": True, "gaps_confirmed": True}, headers=token_for(transcriber))
    return transcriber, order, ta


def test_proofreader_returns_work_for_rework(client, db):
    transcriber, order, ta = _submitted_order(client, db)
    reviewer = make_worker(db, role=UserRole.PROOFREADER)
    pa = make_assignment(db, reviewer, order, role=AssignmentRole.PROOFREADER, status=AssignmentStatus.IN_PROGRESS)

    r = client.post(
        f"/api/v1/worker/assignments/{pa.id}/qa-review",
        json={"accuracy": 70, "formatting": 90, "verification": 80, "first_pass": 60,
              "error_categories": {"omission": 2}, "critical_errors": 1, "approve": True, "gaps_confirmed": True},
        headers=token_for(reviewer),
    )
    assert r.status_code == 201, r.text
    assert r.json()["outcome"] == "blocked"  # critical error overrides approve
    db.refresh(order)
    db.refresh(ta)
    assert order.status == OrderStatus.REWORK_REQUIRED and ta.status == AssignmentStatus.RETURNED

    feedback = client.get("/api/v1/worker/qa-reviews", headers=token_for(transcriber)).json()
    assert feedback["reviews"][0]["score"] == 75.5
    assert feedback["quality"]["tier"] == "provisional"


def test_proofreader_cannot_review_own_transcript(client, db):
    transcriber, order, _ = _submitted_order(client, db)
    pa = make_assignment(db, transcriber, order, role=AssignmentRole.PROOFREADER, status=AssignmentStatus.IN_PROGRESS)
    r = client.post(
        f"/api/v1/worker/assignments/{pa.id}/qa-review",
        json={"accuracy": 100, "formatting": 100, "verification": 100, "first_pass": 100, "approve": True},
        headers=token_for(transcriber),
    )
    assert r.status_code == 400 and r.json()["code"] == "SELF_REVIEW"


def test_profile_edit_resets_verification(client, db):
    w = make_worker(db)
    r = client.patch("/api/v1/worker/profile", json={"csr_number": "CSR-1234"}, headers=token_for(w))
    assert r.status_code == 200
    body = r.json()
    assert body["verification_status"] == "pending" and body["csr_eligible"] is False


def test_overview_and_earnings_start_empty(client, db):
    w = make_worker(db)
    o = client.get("/api/v1/worker/overview", headers=token_for(w)).json()
    assert o["active_jobs"] == 0 and o["assignments"] == [] and len(o["daily_output"]) == 7
    e = client.get("/api/v1/worker/earnings", headers=token_for(w)).json()
    assert e["records"] == [] and e["summary"]["paid"] == 0


def test_dashboard_shows_the_same_tasks_as_the_tasks_page(client, db):
    w, other = make_worker(db), make_worker(db)
    published = make_assignment(db, w, make_order(db), status=AssignmentStatus.OFFERED)
    published.worker_id = None
    mine = make_assignment(db, w, make_order(db), status=AssignmentStatus.IN_PROGRESS)
    theirs = make_assignment(db, other, make_order(db), status=AssignmentStatus.IN_PROGRESS)
    db.commit()
    board = {t["id"] for t in client.get("/api/v1/worker/tasks", headers=token_for(w)).json()}
    dash = client.get("/api/v1/worker/overview", headers=token_for(w)).json()
    assert {t["id"] for t in dash["assignments"]} == board == {str(published.id), str(mine.id)}
    assert str(theirs.id) not in board and dash["offers"] == 1 and dash["active_jobs"] == 1
    # Orders belong to admins (and the client who placed them).
    for path in ("/admin/orders", "/client/orders"):
        assert client.get("/api/v1" + path, headers=token_for(w)).status_code == 403


def test_admin_unpublishes_and_republishes_a_task(client, db):
    w, admin = make_worker(db), make_worker(db, role=UserRole.ADMIN)
    open_task = make_assignment(db, w, make_order(db), status=AssignmentStatus.OFFERED)
    open_task.worker_id = None
    started = make_assignment(db, w, make_order(db), status=AssignmentStatus.IN_PROGRESS)
    done = make_assignment(db, w, make_order(db), status=AssignmentStatus.SUBMITTED_QA)
    db.commit()

    def switch(task, on, who=admin):
        return client.put(f"/api/v1/admin/tasks/{task.id}/published", json={"published": on}, headers=token_for(who))

    def seen():
        return {t["id"] for t in client.get("/api/v1/worker/tasks", headers=token_for(w)).json()}

    assert switch(open_task, False, w).status_code == 403
    assert switch(done, False).status_code == 409
    for task in (open_task, started):
        r = switch(task, False)
        assert r.status_code == 200 and r.json()["published"] is False
    assert seen() == {str(done.id)}
    # Hidden means unreachable by link too, not just missing from the list.
    worker = "/api/v1/worker"
    assert client.get(f"{worker}/tasks/{open_task.id}", headers=token_for(w)).status_code == 404
    assert client.post(f"{worker}/tasks/{open_task.id}/claim", headers=token_for(w)).status_code == 404
    assert client.get(f"{worker}/assignments/{started.id}/workspace", headers=token_for(w)).status_code == 404
    assert {t["id"]: t["published"] for t in client.get("/api/v1/admin/tasks", headers=token_for(admin)).json()}[
        str(started.id)
    ] is False
    assert switch(open_task, True).status_code == switch(started, True).status_code == 200
    assert seen() == {str(open_task.id), str(started.id), str(done.id)}
    assert client.get(f"{worker}/assignments/{started.id}/workspace", headers=token_for(w)).status_code == 200
    actions = [a.action for a in db.scalars(select(AuditLog)) if a.action.startswith("task.")]
    assert actions.count("task.unpublished") == actions.count("task.republished") == 2


def test_task_lock_is_valid_on_postgresql():
    """The suite runs on SQLite, which ignores row locks; PostgreSQL rejects locking an outer-joined table."""
    from types import SimpleNamespace

    from sqlalchemy.dialects import postgresql

    from app.repositories import assignments

    seen = []
    assignments.get_task(SimpleNamespace(scalar=seen.append), None, lock=True)
    assert str(seen[0].compile(dialect=postgresql.dialect())).endswith("FOR UPDATE OF assignments")
