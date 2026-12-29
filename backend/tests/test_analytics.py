"""Working months, and figures and advice that match hand-worked examples."""

import json
from datetime import UTC, date, datetime, timedelta
from decimal import Decimal

import httpx
import pytest

from app.core.config import get_settings
from app.models import WorkingMonth
from app.models.enums import AssignmentStatus, UserRole
from app.models.production import PaymentEvent, Quote
from app.services import analytics, wallets, wording
from tests.conftest import make_assignment, make_order, make_worker, token_for

URL = "/api/v1/admin"


def pay(db, amount, at, *, worker=None, cost=None):
    order = make_order(db)
    order.created_at = at
    quote = Quote(order_id=order.id, amount=Decimal(amount), breakdown={}, expires_at=at + timedelta(days=14), payment_status="paid")
    db.add(quote)
    db.flush()
    order.accepted_quote_id = quote.id
    db.add(PaymentEvent(provider_id=str(quote.id), quote_id=quote.id, created_at=at))
    if worker:
        make_assignment(db, worker, order, status=AssignmentStatus.IN_PROGRESS).estimated_pay = Decimal(cost)
    db.commit()
    return order


def test_calendar_months_are_automatic_and_cannot_be_added(client, db):
    admin = make_worker(db, role=UserRole.SUPER_ADMIN)
    pay(db, "10", datetime(2024, 2, 29, 12, tzinfo=UTC))
    head = token_for(admin)
    months = client.get(f"{URL}/working-months", headers=head).json()
    february = next(m for m in months if m["id"] == "2024-02")
    assert (february["start"], february["end"], february["name"]) == ("2024-02-01", "2024-02-29", "February 2024")
    assert client.post(f"{URL}/working-months", json={"start": "2024-02-05", "end": "2024-03-04"}, headers=head).status_code == 405
    assert client.get(f"{URL}/working-months", headers=token_for(make_worker(db))).status_code == 403


def test_calendar_totals_use_the_viewers_days(client, db):
    admin, worker = make_worker(db, role=UserRole.SUPER_ADMIN), make_worker(db)
    db.add(WorkingMonth(name="May", start_date=date(2026, 5, 1), end_date=date(2026, 5, 31)))
    pay(db, "100.00", datetime(2026, 4, 30, 21, 30, tzinfo=UTC))  # Already May 1 in Nairobi.
    pay(db, "50.00", datetime(2026, 5, 31, 21, 30, tzinfo=UTC))  # Already June 1 in Nairobi.
    wallets.adjust(db, admin=admin, worker_id=worker.id, amount=Decimal("30.00"))
    wallets.record_payout(db, admin=admin, worker_id=worker.id, amount=Decimal("30.00"))
    head = token_for(admin)
    nairobi = client.get(f"{URL}/finance/calendar", params={"tz": "Africa/Nairobi", "month": "2026-05"}, headers=head).json()
    assert nairobi["days"]["2026-05-01"]["collected"] == "100.00"
    assert nairobi["days"]["2026-05-01"]["orders"] == 1
    assert any(e["kind"] == "payment" and e["working_month"] == "2026-05" for e in nairobi["days"]["2026-05-01"]["events"])
    utc = client.get(f"{URL}/finance/calendar", params={"month": "2026-05"}, headers=head).json()
    assert utc["days"]["2026-04-30"]["collected"] == "100.00"
    assert utc["days"]["2026-05-31"]["collected"] == "50.00"


def test_a_running_month_is_compared_with_the_same_days_of_the_one_before(db):
    db.add_all([WorkingMonth(name="First", start_date=date(2026, 3, 1), end_date=date(2026, 3, 31)),
                WorkingMonth(name="Second", start_date=date(2026, 4, 1), end_date=date(2026, 4, 30))])  # fmt: skip
    db.commit()
    now = datetime(2026, 4, 10, 12, tzinfo=UTC)
    p = analytics.read_period(db, start=date(2026, 4, 1), end=date(2026, 4, 30), now=now)
    assert (p.name, p.before_name, p.days_left) == ("April 2026", "the first 10 days of March 2026", 21)
    assert (p.before.lower, p.before.upper) == (datetime(2026, 3, 1, tzinfo=UTC), datetime(2026, 3, 11, tzinfo=UTC))
    done = analytics.read_period(db, start=date(2026, 4, 1), end=date(2026, 4, 30), now=datetime(2026, 5, 9, tzinfo=UTC))
    assert done.before.upper == datetime(2026, 4, 1, tzinfo=UTC) and (done.days_left, done.before_name) == (0, "March 2026")
    week = analytics.read_period(db, window=timedelta(days=7), now=now)
    assert week.before.upper == week.span.lower == now - timedelta(days=7)


def test_money_figures_and_advice(client, db):
    admin, worker = make_worker(db, role=UserRole.SUPER_ADMIN), make_worker(db)
    now = datetime.now(UTC)
    pay(db, "100.00", now - timedelta(days=9), worker=worker, cost="40.00")
    pay(db, "200.00", now - timedelta(days=2), worker=worker, cost="50.00")
    pay(db, "100.00", now - timedelta(days=1), worker=worker, cost="130.00")
    data = client.get(f"{URL}/finance/analytics", params={"window": "7d"}, headers=token_for(admin)).json()
    figures = {m["key"]: (m["value"], m["before"], m["change"]) for m in data["metrics"]}
    assert figures["collected"] == ("300.00", "100.00", 200.0)
    assert figures["average"] == ("150.00", "100.00", 50.0)
    assert figures["margin"] == (40.0, 60.0, None)  # (150 - 30) of 300, against 60 of 100.
    found = {f["id"]: f for f in data["findings"]}
    assert "lose $30.00" in found["losing"]["text"] and "1 order" in found["losing"]["text"]
    assert found["kept"]["text"].startswith("After refunds and expert payments you kept $300.00. That is $200.00 more")
    assert {"margin", "one_client", "few", "sales"} <= set(found)
    assert data["findings"][0]["tone"] == "bad"
    # Offered as suggestions, never as orders.
    assert all(f["action"].startswith(("You could", "Consider")) for f in data["findings"] if f["action"])
    assert sum(data["graphs"][0]["series"][0]["values"]) == 300
    assert data["graphs"][1]["series"][1]["values"][-1] == 100
    assert data["orders"][0]["pct"] == -30.0
    # The money figures agree with the Finance overview.
    overview = client.get(f"{URL}/finance", params={"window": "7d"}, headers=token_for(admin)).json()
    assert (overview["clients"]["collected"], overview["net"]) == (figures["collected"][0], figures["kept"][0])


def test_everything_page_covers_the_work_and_respects_access(client, db, monkeypatch):
    from app.services import access

    admin, worker = make_worker(db, role=UserRole.ADMIN), make_worker(db)
    now = datetime.now(UTC)
    for late in (False, False, False, True):
        task = make_assignment(db, worker, make_order(db), status=AssignmentStatus.COMPLETED)
        task.completed_at = task.submitted_at = now - timedelta(hours=1)
        task.due_at = now + timedelta(days=-1 if late else 1)
    stuck = make_assignment(db, worker, make_order(db), status=AssignmentStatus.IN_PROGRESS)
    stuck.due_at = now - timedelta(hours=2)
    db.commit()
    data = client.get(f"{URL}/analytics", params={"window": "24h"}, headers=token_for(admin)).json()
    figures = {m["key"]: m["value"] for m in data["metrics"]}
    assert (figures["tasks"], figures["on_time"], figures["placed"]) == (4, 75.0, 5)
    found = {f["id"]: f["text"] for f in data["findings"]}
    assert "75% of finished tasks were on time (3 of 4)" in found["on_time"] and "from 30% to 95%" in found["on_time"]
    assert found["late"] == "1 task should already be finished."
    assert data["workers"][0] | {"id": "", "worker": ""} == {"id": "", "worker": "", "done": 4, "on_time": 75, "score": None, "not_passed": 0, "working": 1, "late": 1}
    monkeypatch.setattr(access, "permissions_for", lambda *_: {"dashboard.view"})
    limited = client.get(f"{URL}/analytics", params={"window": "24h"}, headers=token_for(admin)).json()
    assert limited["workers"] is None and "collected" not in {m["key"] for m in limited["metrics"]}
    assert client.get(f"{URL}/finance/analytics", headers=token_for(admin)).status_code == 403


@pytest.mark.parametrize("params", [{}, {"window": "24h"}, {"window": "7d"}, {"start": "2026-01-01"}, {"start": "2026-01-01", "end": "2026-01-31"}])
def test_an_empty_site_has_analytics_without_errors(client, db, params):
    admin = make_worker(db, role=UserRole.SUPER_ADMIN)
    for area in ("analytics", "finance/analytics"):
        response = client.get(f"{URL}/{area}", params=params, headers=token_for(admin))
        assert response.status_code == 200, response.text


def test_the_maths():
    assert analytics.change(Decimal(150), Decimal(100)) == 50 and analytics.change(1, 0) is None
    slope, clear = analytics.trend([1, 3, 5, 7, 9, 11, 13, 15])
    assert (round(slope, 6), clear) == (2, True)
    assert analytics.trend([5, 1, 4, 2, 5, 1, 4, 2])[1] is False
    guess = analytics.forecast([10.0, 0, 20, 10, 0, 20, 10], 70, 10)
    assert round(guess["expected"], 2) == 170 and guess["low"] < 170 < guess["high"]
    assert analytics.forecast([10.0, 0, 0, 0, 0, 0, 0], 10, 10) is None  # One payment says nothing about the rest.
    assert analytics.likely_range(3, 4) == (30, 95)
    assert analytics.biggest_share([Decimal(75), Decimal(25)]) == 75


def test_wording_never_sees_or_changes_a_value(monkeypatch):
    texts = {"a": "You kept {kept}, more than {old}.", "b": "{client} paid {share}.", "c": "Up by {diff}.", "d": "All fine."}
    answers = {"a": "You kept {kept}. That beats {old}.", "b": "{share} came from {client}.", "c": "Up by {diff}, about 20%.", "d": 5}
    sent = []

    def post(url, **request):
        sent.append(request)
        return httpx.Response(200, json={"candidates": [{"content": {"parts": [{"text": f"```json\n{json.dumps(answers)}\n```"}]}}]}, request=httpx.Request("POST", url))

    monkeypatch.setattr(wording, "_cache", {})
    monkeypatch.setattr(wording.httpx, "post", post)
    monkeypatch.setattr(get_settings(), "google_ai_api_key", "")
    assert wording.improve(texts) == {} and not sent
    monkeypatch.setattr(get_settings(), "google_ai_api_key", "test-key")
    assert wording.improve(texts) == {"a": answers["a"]}  # Swapped, added or missing values are refused.
    assert wording.improve({"a": texts["a"]}) == {"a": answers["a"]} and len(sent) == 1
    monkeypatch.setattr(wording.httpx, "post", lambda url, **_: httpx.Response(429, request=httpx.Request("POST", url)))
    assert wording.improve({"z": "New {one}."}) == {}


def test_all_time_growth_ends_at_actual_collections(db):
    pay(db, "12.00", datetime.now(UTC) - timedelta(days=40))
    pay(db, "23.00", datetime.now(UTC) - timedelta(days=2))
    result, _ = analytics.analyse(db, area="all")
    growth = next(g for g in result["graphs"] if g["title"] == "Collections growth")
    assert growth["series"][0]["values"][-1] == 35.0
    assert next(m["value"] for m in result["metrics"] if m["key"] == "collected") == "35.00"
