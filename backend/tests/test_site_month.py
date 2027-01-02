"""Calendar preview is independent; applying a month scopes authenticated records."""

from datetime import UTC, datetime
from decimal import Decimal

import pytest
from sqlalchemy import select
from starlette.requests import Request

from app.models import Order
from app.models.enums import UserRole
from app.services.site_month import configure, month_scope
from tests.conftest import make_assignment, make_order, make_worker, token_for


def request(path, month, method="GET"):
    return Request({"type": "http", "method": method, "path": path,
                    "headers": [(b"x-working-month", month.encode()), (b"x-working-timezone", b"UTC")]})


def test_leap_month_and_timezone_boundaries():
    leap = month_scope("2024-02", "America/New_York")
    assert leap.end.day == 29
    assert leap.lower == datetime(2024, 2, 1, 5, tzinfo=UTC)
    assert leap.upper == datetime(2024, 3, 1, 5, tzinfo=UTC)
    dst = month_scope("2024-03", "America/New_York")
    assert dst.upper == datetime(2024, 4, 1, 4, tzinfo=UTC)


def test_month_queries_exclude_other_months_without_losing_old_parents(db):
    worker = make_worker(db)
    parent = make_order(db)
    parent.created_at = datetime(2023, 1, 5, tzinfo=UTC)
    first, second = make_order(db), make_order(db)
    first.created_at = datetime(2024, 2, 10, tzinfo=UTC)
    second.created_at = datetime(2024, 3, 10, tzinfo=UTC)
    task = make_assignment(db, worker, parent)
    task.created_at = datetime(2024, 2, 15, tzinfo=UTC)
    db.commit()
    configure(db, request("/api/v1/admin/orders", "2024-02"))
    assert [row.id for row in db.scalars(select(Order))] == [first.id]
    configure(db, request("/api/v1/admin/orders", "2024-03"))
    assert [row.id for row in db.scalars(select(Order))] == [second.id]
    configure(db, request("/api/v1/admin/tasks", "2024-02"))
    from app.models import Assignment

    row = db.scalar(select(Assignment).where(Assignment.id == task.id))
    assert row.order.id == parent.id


def test_historical_requests_are_read_only_and_do_not_revoke_live_login(client, db):
    admin = make_worker(db, role=UserRole.SUPER_ADMIN)
    head = token_for(admin) | {"X-Working-Month": "2024-02", "X-Working-Timezone": "UTC"}
    response = client.get("/api/v1/admin/orders", headers=head)
    assert response.status_code == 200, response.text
    assert response.json() == []
    denied = client.put("/api/v1/admin/workers/00000000-0000-0000-0000-000000000000/quality-tier", headers=head, json={"tier": "S"})
    assert denied.status_code == 409, denied.text
    assert denied.json()["code"] == "HISTORICAL_MONTH_READ_ONLY"
    assert client.get("/api/v1/public/session", headers=head).status_code == 200
    assert "site_month" not in db.info


def test_calendar_preview_ignores_applied_site_month(client, db):
    admin, worker = make_worker(db, role=UserRole.SUPER_ADMIN), make_worker(db)
    order = make_order(db)
    order.created_at = datetime(2024, 3, 5, 10, tzinfo=UTC)
    task = make_assignment(db, worker, order)
    task.created_at = datetime(2024, 3, 5, 11, tzinfo=UTC)
    task.submitted_at = datetime(2024, 3, 6, 12, tzinfo=UTC)
    db.commit()
    response = client.get("/api/v1/admin/finance/calendar?month=2024-03", headers=token_for(admin) | {"X-Working-Month": "2024-02"})
    assert response.status_code == 200, response.text
    data = response.json()
    assert data["month"]["start"] == "2024-03-01" and data["month"]["end"] == "2024-03-31"
    assert {e["kind"] for e in data["days"]["2024-03-05"]["events"]} == {"order", "task"}
    assert data["days"]["2024-03-06"]["events"][0]["label"] == "Task submitted"


def test_historical_wallet_uses_dated_ledger_without_changing_live_balance(db):
    from app.models import Wallet, WalletTransaction
    from app.services import pay_engine, wallets

    admin, worker = make_worker(db, role=UserRole.SUPER_ADMIN), make_worker(db)
    wallets.adjust(db, admin=admin, worker_id=worker.id, amount=Decimal(10))
    wallets.adjust(db, admin=admin, worker_id=worker.id, amount=Decimal(20))
    for tx in db.scalars(select(WalletTransaction)):
        tx.created_at = datetime(2024, 2 if tx.amount == 10 else 3, 15, tzinfo=UTC)
    db.commit()
    configure(db, request("/api/v1/admin/finance", "2024-02"))
    account = pay_engine.accounts(db, worker.id)[worker.id, "USD"]
    assert account.balance == Decimal(10) and account.adds_up
    assert db.scalar(select(Wallet.balance).where(Wallet.worker_id == worker.id)) == Decimal(30)


@pytest.mark.parametrize("key", ["2024-13", "1900-01", "2024-2", "2099-01"])
def test_invalid_or_future_site_month_is_rejected(key):
    from app.core.errors import DomainError

    with pytest.raises(DomainError):
        month_scope(key)


def test_month_scope_adapts_joined_order_alias(db):
    from sqlalchemy.orm import joinedload

    from app.models import Assignment
    worker=make_worker(db)
    order=make_order(db)
    task=make_assignment(db,worker,order)
    task.created_at=order.created_at=datetime(2024,2,15,tzinfo=UTC)
    db.commit()
    configure(db,request("/api/v1/worker/tasks","2024-02"))
    statement=select(Assignment).options(joinedload(Assignment.order))
    result=db.scalars(statement).all()
    assert len(result)==1 and result[0].order.id==order.id
