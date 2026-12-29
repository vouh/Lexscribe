"""Administrator invoice management. Client access remains on the owned-order invoice route."""

import uuid
from typing import Literal

from fastapi import APIRouter, Query

from app.api.periods import Period
from app.schemas.invoices import InvoiceCreate, InvoiceSend
from app.security.rbac import CurrentAdmin, DbSession, require_permission
from app.services import invoices

router = APIRouter(prefix="/admin/invoices", tags=["invoices"])


@router.get("", dependencies=[require_permission("finance.view")])
def list_invoices(_: CurrentAdmin, db: DbSession, period: Period, q: str = Query("", max_length=200),
                  status: Literal["all", "unpaid", "deposit_paid", "secured", "paid", "refunded", "superseded"] = "all",
                  offset: int = Query(0, ge=0), limit: int = Query(50, ge=1, le=100)):
    return invoices.list_invoices(db, q=q, status=status, offset=offset, limit=limit, **period)


@router.get("/options", dependencies=[require_permission("finance.view")])
def invoice_options(_: CurrentAdmin, db: DbSession):
    return invoices.options(db)


@router.post("", status_code=201, dependencies=[require_permission("finance.edit")])
def create_invoice(body: InvoiceCreate, admin: CurrentAdmin, db: DbSession):
    return invoices.create(db, admin, body)


@router.get("/{quote_id}", dependencies=[require_permission("finance.view")])
def invoice(quote_id: uuid.UUID, _: CurrentAdmin, db: DbSession):
    return invoices.get(db, quote_id)


@router.post("/{quote_id}/send", dependencies=[require_permission("finance.edit")])
def send_invoice(quote_id: uuid.UUID, body: InvoiceSend, admin: CurrentAdmin, db: DbSession):
    return invoices.send(db, admin, quote_id, body.request_id)
