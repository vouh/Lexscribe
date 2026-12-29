"""Settlement closes once, requires independent approval, and records payouts atomically."""

import uuid
from datetime import UTC, datetime, timedelta
from decimal import Decimal

import pytest
from sqlalchemy import func, select

from app.core.errors import Conflict, Forbidden
from app.models import PayrollRecord, SettlementBatch, SettlementLine, Wallet, WalletTransaction
from app.models.enums import AssignmentRole, PayrollStatus, UserRole, WalletTxType
from app.services import pay_engine, settlement
from tests.conftest import make_order, make_worker, token_for


def record(db, worker, amount=100):
    first = datetime.now(UTC).replace(day=1, hour=0, minute=0, second=0, microsecond=0)
    at = first - timedelta(days=5)
    row = PayrollRecord(order_id=make_order(db).id, worker_id=worker.id, role=AssignmentRole.TRANSCRIBER,
                        currency="USD", base_amount=amount, surcharge_amount=0, share_pct=100, calculated_amount=amount,
                        status=PayrollStatus.PAYABLE, created_at=at)
    db.add(row)
    db.commit()
    return row, (first - timedelta(days=1)).strftime("%Y-%m")


def test_settlement_approval_and_retry_safe_payout(client, db):
    closer, approver, worker = make_worker(db, role=UserRole.ADMIN), make_worker(db, role=UserRole.ADMIN), make_worker(db)
    row, month = record(db, worker)
    result = settlement.create(db, closer, month)
    identity = uuid.UUID(result["id"])
    result = settlement.close(db, closer, identity)
    assert result["lines"][0]["ready"] == "100.00" and result["status"] == "closed"
    with pytest.raises(Forbidden):
        settlement.approve(db, closer, identity)
    settlement.approve(db, approver, identity)
    paid = settlement.pay(db, closer, identity, "bank-test-reference")
    assert paid["status"] == "paid"
    settlement.pay(db, closer, identity, "same-transfer-retry")
    assert db.scalar(select(func.count()).select_from(WalletTransaction).where(WalletTransaction.tx_type == WalletTxType.PAYOUT)) == 1
    assert db.scalar(select(Wallet.balance).where(Wallet.worker_id == worker.id)) == 0
    assert db.get(PayrollRecord, row.id).status == PayrollStatus.PAID
    statement = client.get("/api/v1/worker/settlements", headers=token_for(worker))
    assert statement.status_code == 200 and len(statement.json()[0]["lines"]) == 1
    other = make_worker(db)
    assert client.get("/api/v1/worker/settlements", headers=token_for(other)).json() == []


def test_cross_currency_credit_preserves_source_and_target_accounting(db):
    from app.api.v1.settlement import RateIn

    admin, worker = make_worker(db, role=UserRole.SUPER_ADMIN), make_worker(db, payout_currency="KES")
    row, month = record(db, worker, 10)
    identity = uuid.UUID(settlement.create(db, admin, month)["id"])
    settlement.close(db, admin, identity)
    with pytest.raises(Conflict):
        settlement.approve(db, admin, identity)
    settlement.set_rates(db, admin, identity, [RateIn(currency="USD", payout_currency="KES", rate=130, fee=10, source="Approved bank test rate")])
    settlement.approve(db, admin, identity)
    result = settlement.pay(db, admin, identity, "KES-transfer-test")
    assert Decimal(result["lines"][0]["payout_amount"]) == 1290
    assert pay_engine.credits(db)[row.id] == Decimal(10)
    accounts = pay_engine.accounts(db, worker.id)
    assert all(account.owed == 0 and account.adds_up for account in accounts.values())


def test_changed_pay_prevents_partial_batch_and_holds_carry_forward(db):
    admin = make_worker(db, role=UserRole.SUPER_ADMIN)
    first, second = make_worker(db), make_worker(db)
    record(db, first)
    changed, month = record(db, second)
    held, _ = record(db, first, 20)
    held.status, held.retained_amount, held.retention_release_at = PayrollStatus.HELD, Decimal(1), datetime.now(UTC) + timedelta(days=7)
    db.commit()
    identity = uuid.UUID(settlement.create(db, admin, month)["id"])
    closed = settlement.close(db, admin, identity)
    assert sum(Decimal(line["held"]) for line in closed["lines"]) == 1
    settlement.approve(db, admin, identity)
    changed.status = PayrollStatus.DISPUTED
    db.commit()
    with pytest.raises(Conflict):
        settlement.pay(db, admin, identity, "not-recorded")
    assert db.scalar(select(func.count()).select_from(WalletTransaction)) == 0
    assert db.get(SettlementBatch, identity).status == "approved"
    assert db.scalar(select(func.count()).select_from(SettlementLine)) == 2
