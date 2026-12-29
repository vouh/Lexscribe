"""Notifications, sign-in codes, admin operations, pricing rules, volumes and model adapters."""

import uuid
from datetime import UTC, datetime, timedelta
from decimal import Decimal
from types import SimpleNamespace

import pytest
from sqlalchemy import select

from app.core.config import get_settings
from app.models import Notification, Order, PayrollRecord, User
from app.models.enums import AssignmentStatus, PayrollStatus, UserRole
from app.models.production import Quote
from tests.conftest import make_assignment, make_order, make_segments, make_worker, token_for
from tests.test_production_e2e import body, paid, post, setup_order


def get(client, user, path, status=200):
    r = client.get("/api/v1" + path, headers=token_for(user))
    assert r.status_code == status, r.text
    return r


def kinds(db, user):
    return [n.kind for n in db.scalars(select(Notification).where(Notification.user_id == user.id))]


def test_order_events_notify_the_right_people_and_only_with_the_reference(client, db, outbox):
    customer, admin, oid = setup_order(client, db)
    assert kinds(db, admin) == ["order_new"] and kinds(db, customer) == ["quote_ready"]
    paid(db, oid)
    assert kinds(db, customer) == ["quote_ready", "payment_received"]
    assert outbox and all("Test matter" not in str(m) for m in outbox)
    mine = get(client, customer, "/account/notifications").json()
    assert mine["unread"] == 2 and mine["items"][0]["href"] == f"/client/orders/{oid}"
    path = f"/api/v1/account/notifications/{mine['items'][0]['id']}/read"
    assert client.post(path, headers=token_for(admin)).status_code == 404
    assert client.post(path, headers=token_for(customer)).status_code == 200
    for item in mine["items"][1:]:
        assert client.post(f"/api/v1/account/notifications/{item['id']}/read", headers=token_for(customer)).status_code == 200
    assert get(client, customer, "/account/notifications").json()["unread"] == 0


def test_rolled_back_action_sends_nothing(db, outbox):
    from app import audit

    make_worker(db, role=UserRole.ADMIN)
    order = make_order(db)
    audit.record(db, actor_id=None, action="order.intake_created", entity_type="order", entity_id=order.id)
    db.rollback()
    db.commit()
    assert outbox == [] and db.scalar(select(Notification)) is None


def test_many_claims_one_accepted_and_the_rest_told(client, db):
    first, second, third = (make_worker(db) for _ in range(3))
    admin = make_worker(db, role=UserRole.ADMIN)
    task = make_assignment(db, first, make_order(db), status=AssignmentStatus.OFFERED)
    task.worker_id = None
    db.commit()
    for w in (first, second, third):
        r = post(client, w, f"/worker/tasks/{task.id}/claim")
        assert r["status"] == "waiting_approval" and not r["available_to_claim"]
    again = client.post(f"/api/v1/worker/tasks/{task.id}/claim", headers=token_for(first))
    assert again.status_code == 409
    # Another worker still sees it as open, and never learns who else asked.
    fresh = make_worker(db)
    seen = get(client, fresh, "/worker/tasks").json()[0]
    assert seen["status"] == "offered" and seen["available_to_claim"]
    people = get(client, admin, f"/admin/tasks/{task.id}/people").json()
    assert [c["id"] for c in people["claims"]] == [str(w.id) for w in (first, second, third)]

    base = f"/admin/tasks/{task.id}/claims"
    listed = client.get("/api/v1/admin/tasks/claims", headers=token_for(admin)).json()
    assert [(row["id"], [c["id"] for c in row["claims"]]) for row in listed] == [(str(task.id), [str(w.id) for w in (first, second, third)])]
    assert all(c["blockers"] == [] and c["claimed_at"] for c in listed[0]["claims"])
    assert client.get("/api/v1/admin/tasks/claims", headers=token_for(first)).status_code == 403
    count = "/api/v1/admin/tasks/claims/count"
    assert client.get(count, headers=token_for(admin)).json() == {"count": 3}
    assert client.get(count, headers=token_for(first)).status_code == 403
    assert {n.href for n in db.scalars(select(Notification).where(Notification.kind == "claim_requested"))} == {"/admin/tasks/claims"}
    assert post(client, admin, f"{base}/{first.id}/reject")["claim_count"] == 2
    given = post(client, admin, f"{base}/{third.id}/approve")
    assert given["worker_id"] == str(third.id) and given["status"] == "offered" and given["claim_count"] == 0
    assert kinds(db, third) == ["claim_approved"]
    assert kinds(db, first) == kinds(db, second) == ["claim_rejected"]
    assert get(client, second, "/worker/tasks").json() == []
    assert client.post(f"/api/v1/worker/assignments/{task.id}/accept", headers=token_for(second)).status_code == 404
    assert client.get(count, headers=token_for(admin)).json() == {"count": 0}
    late = client.post(f"/api/v1/admin/tasks/{task.id}/claims/{second.id}/approve", headers=token_for(admin))
    assert late.status_code == 409
    post(client, third, f"/worker/assignments/{task.id}/accept")


def test_admin_moves_a_started_task(client, db):
    from app.repositories.assignments import has_transcribed

    old, new, admin = make_worker(db), make_worker(db), make_worker(db, role=UserRole.ADMIN)
    unfit = make_worker(db, eligible=False)
    order = make_order(db)
    task = make_assignment(db, old, order, status=AssignmentStatus.OFFERED)
    post(client, old, f"/worker/assignments/{task.id}/accept")
    url = f"/api/v1/admin/tasks/{task.id}"
    assert client.post(f"{url}/assign", json={"worker_id": str(unfit.id)}, headers=token_for(admin)).status_code == 422
    assert task.worker_id == old.id
    workers = {w["id"]: w["blockers"] for w in get(client, admin, f"/admin/tasks/{task.id}/people").json()["workers"]}
    assert workers[str(new.id)] == [] and workers[str(unfit.id)]
    assert client.post(f"{url}/assign", json={"worker_id": str(new.id)}, headers=token_for(old)).status_code == 403

    task.published = False
    db.commit()
    r = client.post(f"{url}/assign", json={"worker_id": str(new.id)}, headers=token_for(admin))
    assert r.json()["published"], "an assigned worker must be able to see the task"
    assert r.status_code == 200 and r.json()["worker_id"] == str(new.id) and r.json()["status"] == "offered"
    assert str(task.id) in {row["id"] for row in get(client, new, "/worker/tasks").json()}
    assert str(task.id) not in {row["id"] for row in get(client, old, "/worker/tasks").json()}
    assert kinds(db, old) == ["task_withdrawn"] and kinds(db, new) == ["task_offered"]
    assert has_transcribed(db, old.id, order.id), "the first transcriber must not proofread this order"
    taskers = get(client, admin, f"/admin/orders/{order.id}").json()["taskers"]
    assert {p["worker_id"] for p in taskers} == {str(old.id), str(new.id)}
    assert next(p for p in taskers if p["worker_id"] == str(old.id))["pay"] is None
    assert next(p for p in taskers if p["worker_id"] == str(new.id))["current"] is True
    post(client, new, f"/worker/assignments/{task.id}/accept")

    opened = post(client, admin, f"/admin/tasks/{task.id}/open")
    assert opened["worker_id"] is None and opened["status"] == "offered"
    assert client.post(f"{url}/open", headers=token_for(admin)).status_code == 409
    task.status = AssignmentStatus.SUBMITTED_QA
    db.commit()
    assert client.post(f"{url}/open", headers=token_for(admin)).status_code == 409


def test_order_taskers_include_previous_workers_from_legacy_acceptance_records(client, db):
    old, new, admin = make_worker(db), make_worker(db), make_worker(db, role=UserRole.ADMIN)
    order = make_order(db)
    task = make_assignment(db, old, order, status=AssignmentStatus.OFFERED)
    post(client, old, f"/worker/assignments/{task.id}/accept")
    # Legacy assignments may retain acceptance evidence without a withdrawn claim.
    task.worker_id, task.status, task.accepted_at = new.id, AssignmentStatus.OFFERED, None
    db.commit()
    people = get(client, admin, f"/admin/orders/{order.id}").json()["taskers"]
    assert len(people) == 2
    assert {p["worker_id"] for p in people} == {str(old.id), str(new.id)}
    previous = next(p for p in people if p["worker_id"] == str(old.id))
    assert previous["current"] is False and previous["status"] == "reassigned" and previous["pay"] is None


def test_templates_can_be_edited_and_restored(client, db, outbox):
    _customer, admin, oid = setup_order(client, db)
    url = "/api/v1/admin/notification-templates/payment_received"
    r = client.put(url, headers=token_for(admin), json={"title": "Paid {reference} {oops}", "body": "Thanks", "email": False})
    assert r.status_code == 200, r.text
    outbox.clear()
    paid(db, oid)
    row = db.scalar(select(Notification).where(Notification.kind == "payment_received"))
    assert row.title == f"Paid {db.get(Order, oid).reference} {{oops}}" and row.body == "Thanks"
    assert not [m for m in outbox if m["kind"] == "payment_received"]
    restored = client.delete(url, headers=token_for(admin)).json()
    assert not next(t for t in restored if t["kind"] == "payment_received")["customized"]
    assert client.put(url, headers=token_for(make_worker(db)), json={}).status_code == 403


def test_reminders_are_sent_once_and_again_after_a_new_deadline(db):
    from app.services.notify import run_reminders

    worker, admin = make_worker(db), make_worker(db, role=UserRole.ADMIN)
    task = make_assignment(db, worker, make_order(db), status=AssignmentStatus.IN_PROGRESS)
    run_reminders(db)
    assert kinds(db, worker) == []
    task.due_at = datetime.now(UTC) + timedelta(hours=3)
    db.commit()
    run_reminders(db)
    run_reminders(db)
    assert kinds(db, worker) == ["task_due_soon"] and kinds(db, admin) == []
    run_reminders(db, now=datetime.now(UTC) + timedelta(hours=4))
    assert kinds(db, worker) == ["task_due_soon", "task_overdue"] and kinds(db, admin) == ["task_overdue_admin"]


def test_email_escapes_names():
    from app.services.notify import render_email

    html, _ = render_email({"name": "<b>x</b>", "title": "T", "body": "B", "href": None, "kind": "k"})
    assert "<b>x</b>" not in html


@pytest.fixture
def mfa(monkeypatch):
    from app.security.auth import otp

    monkeypatch.setattr(get_settings(), "login_mfa_required", True)
    monkeypatch.setattr(otp, "_store", lambda: otp._memory)
    monkeypatch.setattr(otp.secrets, "randbelow", lambda _: 123456)
    monkeypatch.setattr(otp, "send_email", lambda **_: {"status": "sent"})
    otp._memory._data.clear()


def test_staff_sign_in_needs_the_emailed_code(client, db, mfa):
    from app.security.auth.passwords import hash_password

    user = make_worker(db)
    user.password_hash = hash_password("password123")
    db.commit()
    login = lambda **extra: client.post(
        "/api/v1/public/login", json={"email": user.email, "password": "password123", **extra}
    )
    first = login()
    assert first.status_code == 401 and first.json()["code"] == "MFA_REQUIRED" and not first.cookies
    assert login(code="123456").status_code == 200
    # Five wrong guesses kill the code, even for the right answer afterwards.
    login()
    for _ in range(5):
        assert login(code="000000").json()["code"] == "MFA_INVALID"
    assert login(code="123456").json()["code"] == "MFA_INVALID"
    r = client.post("/api/v1/public/otp/challenge", json={"email": user.email, "scope": "mfa-login"})
    assert r.status_code == 400


def test_admin_overview_detail_margin_and_client_timeline(client, db):
    customer, admin, oid = setup_order(client, db)
    paid(db, oid)
    task = make_assignment(db, make_worker(db), db.get(Order, oid), status=AssignmentStatus.IN_PROGRESS)
    task.estimated_pay, task.due_at = Decimal("5.00"), datetime.now(UTC) - timedelta(hours=1)
    db.commit()
    price = db.scalar(select(Quote)).amount
    view = get(client, admin, "/admin/overview").json()
    assert view["needs_attention"][0]["count"] == 1 and view["deadlines"][0]["overdue"]
    assert view["timeline"][-1]["received"] == str(price) and len(view["timeline"]) == 6
    detail = get(client, admin, f"/admin/orders/{oid}").json()
    assert detail["margin"]["margin"] == str(price - 5) and detail["history"] and detail["client"]["email"]
    listed = next(row for row in get(client, admin, "/admin/tasks").json() if row["id"] == str(task.id))
    assert Decimal(listed["margin"]["amount"]) == price - 5
    assert listed["margin"]["currency"] == "USD"
    task.pay_currency = "KES"
    db.commit()
    assert get(client, admin, "/admin/margins").json()[0]["margin"] is None
    listed = next(row for row in get(client, admin, "/admin/tasks").json() if row["id"] == str(task.id))
    assert listed["margin"] is None
    seen = get(client, customer, f"/client/orders/{oid}").json()
    assert {e["label"] for e in seen["timeline"]} == {"Order placed", "Quote issued", "Quote accepted", "Payment confirmed"}
    assert "margin" not in seen and "tasks" not in seen
    for path in ("/admin/overview", f"/admin/orders/{oid}", "/admin/margins", "/admin/audit", "/admin/payroll.csv"):
        get(client, customer, path, status=403)


def test_admin_overview_kpis_and_monthly_graphs(client, db):
    from app.models.enums import AssignmentRole
    from app.models.production import PaymentEvent

    _customer, admin, oid = setup_order(client, db)
    order, quote, now = db.get(Order, oid), db.scalar(select(Quote)), datetime.now(UTC)
    quote.amount, quote.payment_status, order.accepted_quote_id = Decimal("100.00"), "deposit_paid", quote.id
    # An older order, paid in full before the six months on the graph.
    old = make_order(db)
    old_quote = Quote(order_id=old.id, amount=Decimal("40.00"), breakdown={}, expires_at=now, payment_status="paid")
    old.created_at = now - timedelta(days=400)
    db.add(old_quote)
    db.flush()
    old.accepted_quote_id = old_quote.id
    db.add(PaymentEvent(provider_id="new", quote_id=quote.id))
    db.add(PaymentEvent(provider_id="old", quote_id=old_quote.id, created_at=now - timedelta(days=400)))
    worker = make_worker(db)
    active = make_assignment(db, worker, order, status=AssignmentStatus.SUBMITTED_QA)
    done = make_assignment(db, worker, old, status=AssignmentStatus.COMPLETED)
    proof = make_assignment(db, worker, old, status=AssignmentStatus.COMPLETED)
    proof.role = AssignmentRole.PROOFREADER
    active.accepted_at = done.accepted_at = done.completed_at = proof.completed_at = now
    db.commit()

    def view(**period):
        response = client.get("/api/v1/admin/overview", params=period, headers=token_for(admin))
        assert response.status_code == 200, response.text
        return response.json()

    def column(data, name):
        return [point[name] for point in data["timeline"]]

    everything = view()
    assert everything["kpis"] == {
        "orders": 2,
        "received": "90.00",
        "still_to_pay": "50.00",
        "transcriptions_active": 1,
        "transcriptions_completed": 1,
    }
    assert everything["unit"] == "month" and sum(column(everything, "orders")) == 2
    assert column(everything, "received_total")[0] == "40.00" and column(everything, "received_total")[-1] == "90.00"
    assert (everything["timeline"][-1]["started"], everything["timeline"][-1]["completed"]) == (2, 1)

    # Last month only: the older order and its payment drop out of every card and graph.
    today = now.date()
    month = view(start=str(today - timedelta(days=30)), end=str(today))
    assert month["unit"] == "day" and len(month["timeline"]) == 31
    assert month["kpis"]["orders"] == sum(month["orders_by_status"].values()) == sum(column(month, "orders")) == 1
    assert month["kpis"]["received"] == column(month, "received_total")[-1] == "50.00"
    before = view(start=str(today - timedelta(days=500)), end=str(today - timedelta(days=100)))
    assert before["kpis"] == {
        "orders": 1,
        "received": "40.00",
        "still_to_pay": "0.00",
        "transcriptions_active": 0,
        "transcriptions_completed": 0,
    }
    assert month["needs_attention"] == before["needs_attention"]

    # A day is the viewer's own day: 22:30 UTC on the 1st is already the 2nd in Nairobi.
    order.created_at = datetime(2026, 3, 1, 22, 30, tzinfo=UTC)
    db.commit()
    assert view(start="2026-03-02", end="2026-03-02", tz="Africa/Nairobi")["kpis"]["orders"] == 1
    assert view(start="2026-03-02", end="2026-03-02", tz="not/a-zone")["kpis"]["orders"] == 0

    for bad in ("start=2026-03-02&end=2026-03-01", "start=0002-01-01", "start=2999-01-01"):
        assert client.get(f"/api/v1/admin/overview?{bad}", headers=token_for(admin)).status_code in (400, 422)


def test_super_admin_can_read_client_orders_and_place_test_orders(client, db):
    _customer, admin, _oid = setup_order(client, db)
    assert len(get(client, admin, "/client/orders").json()) == 1
    assert client.post("/api/v1/client/orders", json=body(), headers=token_for(admin)).status_code == 201


def test_audit_search_and_csv_neutralises_formulas(client, db):
    _customer, admin, oid = setup_order(client, db)
    reference = db.get(Order, oid).reference
    found = get(client, admin, f"/admin/audit?q={reference}").json()
    assert found["total"] == 2 and {item["action"] for item in found["items"]} == {"order.intake_created", "quote.issued"}
    admin.full_name = "=HYPERLINK(1)"
    db.commit()
    post(client, admin, f"/admin/orders/{oid}/quote", {"amount": "10", "reason": "Reviewed price"})
    text = get(client, admin, "/admin/audit.csv").text
    assert "'=HYPERLINK(1)" in text and ",=HYPERLINK" not in text


def test_audit_log_explains_entries_in_plain_words(client, db):
    from app import audit
    from app.services import audit_text

    _customer, admin, oid = setup_order(client, db)
    order = db.get(Order, oid)
    order.matter_name = "Smith v Jones"
    audit.record(db, actor_id=admin.id, action="task.updated", entity_type="order", entity_id=oid,
                 meta={"pay": {"from": "6.00 USD", "to": "10 USD"}, "worker_id": str(admin.id), "event_id": "evt_1"})  # fmt: skip
    audit.record(db, actor_id=admin.id, action="media.scan_completed", entity_type="media_file", entity_id=uuid.uuid4(),
                 meta={"clean": True, "checksum": "9d66", "duration_seconds": 62})  # fmt: skip
    db.commit()
    items = {row["action"]: row for row in get(client, admin, "/admin/audit").json()["items"]}
    task = items["task.updated"]
    assert task["label"] == f"Changed a task — Smith v Jones ({order.reference})"
    assert task["about"] == {"label": "Order", "value": f"Smith v Jones ({order.reference})"}
    assert task["lines"] == [{"label": "Pay", "value": "6.00 USD → 10 USD"}, {"label": "Expert", "value": admin.full_name}]
    scan = items["media.scan_completed"]
    assert scan["about"] is None
    assert scan["lines"] == [{"label": "Passed the security check", "value": "Yes"}, {"label": "Length", "value": "1 min 2 s"}]
    # Searching works with the words on the page as well as the stored code.
    assert get(client, admin, "/admin/audit?q=changed a task").json()["total"] == 1
    assert get(client, admin, "/admin/audit?q=task.updated").json()["total"] == 1
    assert audit_text.label("something.new_here") == "Something new here"


def test_audit_names_removed_entities_from_saved_details(db):
    from app.models import AuditLog
    from app.services import audit_text

    cases = [
        ("user.deleted", "user", {"username": "former_worker", "name": "Former Worker"}, "Deleted @former_worker's account"),
        ("role.deleted", "access_role", {"name": "Operations Manager"}, "Deleted a role — Operations Manager"),
        ("resource.deleted", "resource_note", {"title": "Formatting guide"}, "Deleted a resource — Formatting guide"),
        ("contact.deleted", "contact_message", {"name": "Jane Doe"}, "Deleted an enquiry — Jane Doe"),
        ("task.deleted", "assignment", {"task_name": "Civil deposition"}, "Deleted a task — Civil deposition"),
    ]
    for action, kind, meta, expected in cases:
        row = AuditLog(action=action, entity_type=kind, entity_id=str(uuid.uuid4()), meta=meta)
        assert audit_text.explain(db, [row])[0]["label"] == expected


def test_quote_rules_change_estimates_but_not_issued_quotes(client, db):
    _customer, admin, _oid = setup_order(client, db)
    issued = db.scalar(select(Quote)).amount
    before = Decimal(client.post("/api/v1/public/estimate", json=body()).json()["amount"])
    rules = client.get("/api/v1/public/pricing").json()["quote_rules"]
    rules["surcharges"]["true_verbatim"] = "1.25"
    r = client.put("/api/v1/admin/commercial-settings/quote-rules", headers=token_for(admin), json=rules)
    assert r.status_code == 200, r.text
    after = Decimal(client.post("/api/v1/public/estimate", json=body()).json()["amount"])
    assert after - before == Decimal("10.00")  # $1.00 more for each of ten minutes
    assert db.scalar(select(Quote)).amount == issued
    rules["tier_multipliers"]["rush"] = "0"
    r = client.put("/api/v1/admin/commercial-settings/quote-rules", headers=token_for(admin), json=rules)
    assert r.status_code == 422


def test_csr_verification_needs_a_number(client, db):
    admin, worker = make_worker(db, role=UserRole.ADMIN), make_worker(db)
    data = {"verification_status": "verified", "clearance_level": "standard", "review_notes": "Checked register", "csr_eligible": True}
    url = f"/api/v1/admin/workers/{worker.id}/qualification"
    assert client.put(url, headers=token_for(admin), json=data).status_code == 409
    worker.worker_profile.csr_number = "1234"
    db.commit()
    assert client.put(url, headers=token_for(admin), json=data).status_code == 200
    assert worker.worker_profile.csr_eligible


def test_payroll_lists_names_and_payout_is_audited(client, db):
    admin, worker = make_worker(db, role=UserRole.ADMIN), make_worker(db)
    order = make_order(db)
    db.add(PayrollRecord(order_id=order.id, worker_id=worker.id, role="transcriber", currency="USD", base_amount=50,
                         surcharge_amount=0, share_pct=0, calculated_amount=50, retained_amount=0,
                         status=PayrollStatus.PAYABLE))  # fmt: skip
    db.commit()
    row = get(client, admin, "/admin/payroll").json()[0]
    assert row["worker"] == worker.full_name and row["reference"] == order.reference
    post(client, admin, "/admin/wallets/push-payable", {})
    assert kinds(db, worker) == ["wallet_credited"]
    post(client, admin, "/admin/wallets/payouts", {"worker_id": str(worker.id), "amount": "20", "note": "Ref 1"})
    assert get(client, admin, "/admin/audit?q=wallet.payout").json()["total"] == 1


def test_account_profile_keeps_usernames_unique(client, db):
    one, two = make_worker(db), make_worker(db, role=UserRole.CLIENT)
    patch = lambda name: client.patch(
        "/api/v1/account/profile", headers=token_for(two), json={"full_name": "New Name", "username": name}
    )
    assert patch(one.username).status_code == 409
    assert patch("fresh").json()["username"] == "fresh"


def test_volumes_continue_page_numbers_and_split_the_index(db):
    import pymupdf

    from app.documents.export import export_docx, export_pdf
    from app.documents.layout import paginate, volumes

    order = make_order(db, template_options={"volume_pages": 2})
    lines = [(f"Line number {i} of the record.", 1) for i in range(120)]
    lines[110] = ("Number {{SENS:SSN}}123-45-6789{{/SENS}} noted.", 1)
    layout = paginate(order, make_segments(db, order, lines), {})
    parts = volumes(layout)
    assert [(p["first_page"], p["last_page"]) for p in parts] == [(1, 2), (3, 4), (5, 5)]
    assert [page for p in parts for page in p["pages"]] == layout["pages"]
    assert [len(p["sensitive_index"]) for p in parts] == [0, 0, 1]
    with pymupdf.open(stream=export_pdf(parts[1], order.reference), filetype="pdf") as pdf:
        text = "\n".join(page.get_text().replace("\u00a0", " ") for page in pdf)
    assert "VOLUME 2 OF 3" in text and "p. 3" in text and "p. 4" in text and "p. 1\n" not in text
    assert export_docx(parts[2], order.reference).startswith(b"PK")
    order.template_options = {}
    assert volumes(paginate(order, [], {})) == []


def test_volume_download_is_scoped_to_the_client(client, db):
    from app.models.enums import OrderStatus
    from app.models.production import DeliveryVersion, DeliveryVolume

    order, admin = make_order(db, status=OrderStatus.DELIVERED), make_worker(db, role=UserRole.ADMIN)
    version = DeliveryVersion(order_id=order.id, version=1, source_hash="x", snapshot={}, artifacts={},
                              pdf=b"whole", docx=b"d", approved_by=admin.id, pushed_at=datetime.now(UTC))  # fmt: skip
    db.add(version)
    db.flush()
    db.add(DeliveryVolume(delivery_id=version.id, number=2, first_page=3, last_page=4, pdf=b"second", docx=b"d"))
    db.commit()
    owner = db.get(User, order.client_id)
    url = f"/client/orders/{order.id}/deliveries/{version.id}/pdf"
    assert get(client, owner, url).content == b"whole"
    assert get(client, owner, url + "?volume=2").content == b"second"
    get(client, owner, url + "?volume=9", status=404)
    get(client, owner, url + "?volume=2&redacted=true", status=404)
    get(client, make_worker(db, role=UserRole.CLIENT), url + "?volume=2", status=404)
    assert get(client, owner, f"/client/orders/{order.id}").json()["deliveries"][0]["volumes"][0]["number"] == 2


def test_deepgram_and_self_hosted_answers_become_timed_words(monkeypatch):
    from app.ai.providers import deepgram, self_hosted

    monkeypatch.setattr(get_settings(), "deepgram_api_key", "test")
    monkeypatch.setattr(get_settings(), "self_hosted_asr_url", "http://asr.internal/")
    answers = {
        "https://api.deepgram.com/v1/listen": {"results": {"channels": [{"alternatives": [{"words": [
            {"word": "hello", "punctuated_word": "Hello.", "start": 0.5, "end": 1.0, "speaker": 0, "confidence": 0.9},
            {"word": "yes", "start": 1.2, "end": 1.5, "speaker": 1, "confidence": 0.8}]}]}]}},
        "http://asr.internal/transcribe": {"words": [{"start_ms": 0, "end_ms": 400, "speaker": "A", "text": "Hi"}]},
    }  # fmt: skip
    fake = lambda url, **_: SimpleNamespace(is_error=False, json=lambda: answers[url])
    monkeypatch.setattr(deepgram.httpx, "post", fake)
    result = deepgram.DeepgramAdapter().transcribe("https://files.example/a.wav")
    assert [(s.speaker_label, s.text, s.start_ms) for s in result.segments] == [("S1", "Hello.", 500), ("S2", "yes", 1200)]
    hosted = self_hosted.SelfHostedAdapter("qwen3-asr").transcribe("https://files.example/a.wav")
    assert hosted.words[0].text == "Hi" and hosted.segments[0].end_ms == 400


def test_delivered_orders_settle_after_seven_clear_days(client, db):
    from app.models import AuditLog
    from app.models.enums import AssignmentRole, OrderStatus
    from app.models.production import DeliveryVersion
    from app.services.delivery import settle_due

    now, owner = datetime.now(UTC), make_worker(db, role=UserRole.CLIENT)

    def delivered(days, pay_status=PayrollStatus.HELD):
        order = make_order(db, status=OrderStatus.DELIVERED, client_id=owner.id)
        when = now - timedelta(days=days)
        db.add(DeliveryVersion(order_id=order.id, version=1, source_hash="x", snapshot={}, artifacts={},
                               pdf=b"", docx=b"", approved_by=owner.id, created_at=when, pushed_at=when))  # fmt: skip
        db.add(PayrollRecord(
            order_id=order.id, worker_id=make_worker(db).id, role=AssignmentRole.TRANSCRIBER, currency="USD",
            base_amount=6, surcharge_amount=0, share_pct=0, calculated_amount=6, retained_amount=0,
            retention_release_at=when + timedelta(days=7), status=pay_status,
        ))  # fmt: skip
        db.commit()
        return order

    clear, recent, disputed = delivered(8), delivered(6), delivered(8, PayrollStatus.DISPUTED)
    assert settle_due(db) == 1 and settle_due(db) == 0
    assert clear.status == OrderStatus.SETTLEMENT_ELIGIBLE
    assert recent.status == disputed.status == OrderStatus.DELIVERED
    assert db.query(AuditLog).filter_by(action="order.settlement_eligible").count() == 1
    # The client keeps the transcript, with the date it was delivered.
    rows = get(client, owner, "/client/deliveries").json()
    assert rows[0]["id"] == str(recent.id) and str(clear.id) in {r["id"] for r in rows}
    assert next(r for r in rows if r["id"] == str(clear.id))["delivered_at"][:10] == str((now - timedelta(days=8)).date())


def test_clients_never_see_or_set_ai_choices(client, db):
    customer, _, oid = setup_order(client, db, ai_authorized=True, external_ai_authorized=True)
    order = db.get(Order, oid)
    assert not order.ai_authorized and not order.external_ai_authorized
    assert "ai_authorized" not in get(client, customer, f"/client/orders/{oid}").text


def test_stages_follow_the_work_and_admin_can_change_them(client, db):
    from app.models.enums import OrderStatus
    from app.models.production import DeliveryVersion
    from app.services import stages

    owner, admin, oid = setup_order(client, db)
    order = db.get(Order, oid)
    seen = lambda: get(client, owner, f"/client/orders/{oid}").json()
    put = lambda stage, user=admin: client.put(
        f"/api/v1/admin/orders/{oid}/stage", json={"stage": stage}, headers=token_for(user)
    )
    assert seen()["stage"] == "pending"
    assert put("review", owner).status_code == 403 and put("nonsense").status_code == 422
    assert put("review").json()["stage"] == "review" == seen()["stage"]
    assert kinds(db, owner)[-1] == "order_stage"
    assert "Stage changed to Review" in [e["label"] for e in seen()["timeline"]]
    # The real work moving on replaces the admin's choice.
    order.status = OrderStatus.INDEPENDENT_QA
    db.commit()
    assert seen()["stage"] == "qa"
    assert put("finalised").json()["code"] == "NO_TRANSCRIPT"

    order.status = OrderStatus.DELIVERED
    version = DeliveryVersion(order_id=oid, version=1, source_hash="x", snapshot={"transcript": []}, artifacts={},
                              pdf=b"%PDF", docx=b"x", approved_by=admin.id)
    db.add(version)
    db.commit()
    pdf = f"/api/v1/client/orders/{oid}/deliveries/{version.id}/pdf"
    # Finished work stays with us until an admin pushes it.
    assert seen()["stage"] == "completed" and seen()["deliveries"] == []
    assert client.get(pdf, headers=token_for(owner)).status_code == 404
    assert client.get(pdf + "?view=true", headers=token_for(admin)).status_code == 200
    push = f"/api/v1/admin/orders/{oid}/push"
    assert client.post(push, headers=token_for(owner)).status_code == 403
    assert client.post(push, headers=token_for(admin)).json()["stage"] == "awaiting_payment"
    assert kinds(db, owner)[-1] == "payment_due"
    assert client.post(push, headers=token_for(admin)).json()["code"] == "ALREADY_PUSHED"
    assert seen()["stage"] == "awaiting_payment" and seen()["deliveries"] == []
    assert put("finalised").json()["code"] == "PAYMENT_REQUIRED"
    assert client.get(pdf, headers=token_for(owner)).status_code == 409
    assert get(client, owner, "/client/deliveries").json() == []
    # Finished work can still be paid for, even when the original quote date has passed.
    quote = stages.quote_for(db, order)
    quote.expires_at = datetime.now(UTC) - timedelta(days=1)
    order.commercial_gate_required = False
    db.commit()
    pay = client.post(f"/api/v1/client/orders/{oid}/checkout", headers=token_for(owner))
    assert pay.json()["code"] == "PAYMENTS_NOT_CONFIGURED"
    paid(db, oid)
    assert seen()["stage"] == "finalised" and len(seen()["deliveries"]) == 1
    assert client.get(pdf, headers=token_for(owner)).status_code == 200
    assert put("completed").status_code == 200
    assert client.get(pdf, headers=token_for(owner)).status_code == 409
    assert put("finalised").status_code == 200
    assert len(get(client, owner, "/client/deliveries").json()) == 1
    ready = db.query(Notification).filter_by(kind="delivery_ready", user_id=owner.id).all()
    assert ready and ready[-1].href == f"/client/transcripts/{order.id}"
    assert set(stages.LABELS) == set(stages._BY_STATUS.values()) | {"awaiting_payment", "finalised"}


def test_admin_history_lists_all_work_with_the_worker(client, db):
    worker, admin = make_worker(db), make_worker(db, role=UserRole.ADMIN)
    done = make_assignment(db, worker, make_order(db), status=AssignmentStatus.COMPLETED)
    unclaimed = make_assignment(db, worker, make_order(db), status=AssignmentStatus.OFFERED)
    unclaimed.worker_id = None
    db.commit()
    rows = {r["id"]: r for r in get(client, admin, "/admin/work-history").json()}
    assert rows[str(done.id)]["worker"] == worker.full_name and rows[str(done.id)]["order_id"] == str(done.order_id)
    assert rows[str(unclaimed.id)]["worker"] is None
    get(client, worker, "/admin/work-history", 403)
