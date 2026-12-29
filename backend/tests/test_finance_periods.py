"""Every finance view uses the same real date boundaries, without changing balances."""

import csv
import io
from datetime import UTC, date, datetime, timedelta
from decimal import Decimal
from zoneinfo import ZoneInfo

import pytest
from sqlalchemy import select

from app.models import WalletTransaction
from app.models.enums import UserRole
from app.models.production import Quote
from app.services import wallets
from app.services.date_range import DateRange
from tests.conftest import make_order, make_worker, token_for
from tests.test_pay_engine import add_job


def get(client, admin, path, params=None):
    response = client.get(f"/api/v1/admin/{path}", params=params, headers=token_for(admin))
    assert response.status_code == 200, response.text
    return response


def test_invoices_margins_job_pay_and_csv_share_the_period(client, db):
    admin, worker = make_worker(db, role=UserRole.SUPER_ADMIN), make_worker(db)
    now = datetime.now(UTC)
    orders, quotes, jobs = [], [], []
    for days in [40, 0]:
        at = now - timedelta(days=days, hours=1)
        order = make_order(db)
        order.created_at = at
        quote = Quote(order_id=order.id, amount=Decimal("75.00"), currency="USD", breakdown={"reviewed": True},
                      expires_at=now + timedelta(days=14), created_at=at, payment_status="unpaid")
        job = add_job(db, worker, Decimal("10.00"))
        job.created_at = at
        db.add(quote)
        orders.append(order)
        quotes.append(quote)
        jobs.append(job)
    db.commit()
    for period in [{"window": "24h"}, {"window": "7d"}, {"start": str((now - timedelta(days=30)).date())},
                   {"start": str(now.date()), "end": str(now.date()), "tz": "UTC"}]:
        assert [row["order_id"] for row in get(client, admin, "margins", period).json()] == [str(orders[1].id)]
        invoice_page = get(client, admin, "invoices", {**period, "limit": 1}).json()
        assert [row["id"] for row in invoice_page["items"]] == [str(quotes[1].id)]
        assert invoice_page["has_more"] is False
        assert [row["id"] for row in get(client, admin, "payroll", period).json()] == [str(jobs[1].id)]
        exported = list(csv.DictReader(io.StringIO(get(client, admin, "payroll.csv", period).text)))
        assert len(exported) == 1 and exported[0]["reference"] == jobs[1].order.reference
    assert len(get(client, admin, "invoices").json()["items"]) == 2
    assert len(get(client, admin, "payroll").json()) == 2


def test_worker_activity_filter_keeps_current_and_running_balances(client, db):
    admin = make_worker(db, role=UserRole.SUPER_ADMIN)
    worker, inactive = make_worker(db), make_worker(db)
    for person in [worker, inactive]:
        wallets.adjust(db, admin=admin, worker_id=person.id, amount=Decimal("100.00"))
    old = datetime.now(UTC) - timedelta(days=40)
    for tx in db.scalars(select(WalletTransaction)):
        tx.created_at = old
    db.commit()
    wallets.record_payout(db, admin=admin, worker_id=worker.id, amount=Decimal("10.00"))
    period = {"window": "24h"}
    found = get(client, admin, "worker-pay", period).json()
    assert [row["worker_id"] for row in found["workers"]] == [str(worker.id)]
    assert found["workers"][0]["balance"] == "90.00"
    assert found["totals"][0]["balance"] == "90.00"
    statement = get(client, admin, f"worker-pay/{worker.id}", period).json()
    assert len(statement["ledger"]) == 1
    assert statement["ledger"][0]["balance"] == "90.00"  # Includes the opening balance from before the filter.
    assert statement["accounts"][0]["balance"] == "90.00"
    assert len(get(client, admin, "worker-pay").json()["workers"]) == 2


def test_custom_days_use_the_viewers_timezone_and_include_the_end_day():
    dates = DateRange(start=date(2026, 12, 1), end=date(2026, 12, 1), tz=ZoneInfo("Africa/Nairobi"),
                      now=datetime(2026, 12, 29, tzinfo=UTC))
    assert not dates.contains(datetime(2026, 11, 30, 20, 59, tzinfo=UTC))
    assert dates.contains(datetime(2026, 11, 30, 21, tzinfo=UTC))
    assert dates.contains(datetime(2026, 12, 1, 20, 59, tzinfo=UTC))
    assert not dates.contains(datetime(2026, 12, 1, 21, tzinfo=UTC))


@pytest.mark.parametrize("path", ["finance", "margins", "invoices", "payroll", "payroll.csv", "worker-pay"])
def test_every_finance_endpoint_rejects_conflicting_or_reversed_ranges(client, db, path):
    admin = make_worker(db, role=UserRole.SUPER_ADMIN)
    for params in [{"window": "24h", "start": "2026-01-01"}, {"start": "2026-02-01", "end": "2026-01-01"}]:
        response = client.get(f"/api/v1/admin/{path}", params=params, headers=token_for(admin))
        assert response.status_code == 400, response.text
