"""Settlement administration and expert-owned monthly statements."""

import uuid
from decimal import Decimal

from fastapi import APIRouter
from fastapi.responses import Response
from pydantic import BaseModel, Field
from sqlalchemy import select

from app.models import SettlementBatch, SettlementLine
from app.security.rbac import CurrentAdmin, CurrentWorker, DbSession, require_permission
from app.services import settlement

router = APIRouter(tags=["monthly settlement"])


class MonthIn(BaseModel):
    month: str = Field(pattern=r"^20\d{2}-(0[1-9]|1[0-2])$")


class RateIn(BaseModel):
    currency: str = Field(pattern=r"^[A-Z]{3}$")
    payout_currency: str = Field(pattern=r"^[A-Z]{3}$")
    rate: Decimal = Field(gt=0, le=1000000, max_digits=18, decimal_places=8)
    fee: Decimal = Field(default=0, ge=0, max_digits=14, decimal_places=2)
    source: str = Field(min_length=3, max_length=200)


class RatesIn(BaseModel):
    rates: list[RateIn] = Field(max_length=100)


class PaidIn(BaseModel):
    transfer_reference: str = Field(min_length=3, max_length=200)

class ReopenIn(BaseModel):
    reason: str = Field(min_length=10,max_length=2000)

@router.post('/admin/settlements/{identity}/reopen',dependencies=[require_permission('finance.approve')])
def reopen(identity:uuid.UUID,body:ReopenIn,admin:CurrentAdmin,db:DbSession):
    return settlement.reopen(db,admin,identity,body.reason)


@router.get("/admin/settlements", dependencies=[require_permission("finance.view")])
def list_batches(_: CurrentAdmin, db: DbSession):
    return [settlement.output(db, row) for row in db.scalars(select(SettlementBatch).order_by(SettlementBatch.month.desc()))]


@router.post("/admin/settlements", dependencies=[require_permission("finance.edit")])
def create(body: MonthIn, admin: CurrentAdmin, db: DbSession):
    return settlement.create(db, admin, body.month)


@router.post("/admin/settlements/{identity}/close", dependencies=[require_permission("finance.edit")])
def close(identity: uuid.UUID, admin: CurrentAdmin, db: DbSession):
    return settlement.close(db, admin, identity)


@router.put("/admin/settlements/{identity}/rates", dependencies=[require_permission("finance.edit")])
def rates(identity: uuid.UUID, body: RatesIn, admin: CurrentAdmin, db: DbSession):
    return settlement.set_rates(db, admin, identity, body.rates)


@router.post("/admin/settlements/{identity}/approve", dependencies=[require_permission("finance.approve")])
def approve(identity: uuid.UUID, admin: CurrentAdmin, db: DbSession):
    return settlement.approve(db, admin, identity)


@router.post("/admin/settlements/{identity}/pay", dependencies=[require_permission("finance.pay")])
def pay(identity: uuid.UUID, body: PaidIn, admin: CurrentAdmin, db: DbSession):
    return settlement.pay(db, admin, identity, body.transfer_reference)


@router.get("/admin/settlements/{identity}/csv", dependencies=[require_permission("finance.view")])
def export(identity: uuid.UUID, _: CurrentAdmin, db: DbSession):
    return Response(settlement.export(db, identity), media_type="text/csv", headers={"Content-Disposition": 'attachment; filename="settlement.csv"', "Cache-Control": "private, no-store"})


@router.get("/worker/settlements")
def statements(worker: CurrentWorker, db: DbSession):
    rows = db.scalars(select(SettlementBatch).join(SettlementLine, SettlementLine.batch_id == SettlementBatch.id)
                      .where(SettlementLine.worker_id == worker.id, SettlementBatch.status.in_(["approved", "paid"]))
                      .distinct().order_by(SettlementBatch.month.desc()))
    return [settlement.output(db, row, worker.id) for row in rows]
