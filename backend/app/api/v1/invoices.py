"""Administrator invoice management. Client access remains on the owned-order invoice route."""

import uuid
from typing import Literal

from fastapi import APIRouter, Query, Response

from app.api.periods import Period
from app.models import Order
from app.models.production import Quote
from app.schemas.invoices import DefaultTemplateIn, InvoiceCreate, InvoicePreview, InvoiceSend, TemplateIn
from app.security.rbac import CurrentAdmin, DbSession, require_permission
from app.services import invoice_templates, invoices

router = APIRouter(prefix="/admin/invoices", tags=["invoices"])


@router.get("", dependencies=[require_permission("finance.view")])
def list_invoices(_: CurrentAdmin, db: DbSession, period: Period, q: str = Query("", max_length=200),
                  status: Literal["all", "unpaid", "deposit_paid", "secured", "paid", "refunded", "superseded"] = "all",
                  offset: int = Query(0, ge=0), limit: int = Query(50, ge=1, le=100)):
    return invoices.list_invoices(db, q=q, status=status, offset=offset, limit=limit, **period)


@router.get("/options", dependencies=[require_permission("finance.view")])
def invoice_options(_: CurrentAdmin, db: DbSession):
    return invoices.options(db)


@router.get("/templates", dependencies=[require_permission("finance.view")])
def templates(_: CurrentAdmin, db: DbSession):
    return invoice_templates.listed(db)


@router.post("/templates", status_code=201, dependencies=[require_permission("finance.edit")])
def save_template(body: TemplateIn, admin: CurrentAdmin, db: DbSession):
    return invoice_templates.create(db, admin, body.name, body.design)


@router.put("/templates/default", status_code=204, dependencies=[require_permission("finance.edit")])
def default_template(body: DefaultTemplateIn, admin: CurrentAdmin, db: DbSession):
    invoice_templates.make_default(db, admin, body.ref)


@router.put("/templates/{template_id}", dependencies=[require_permission("finance.edit")])
def change_template(template_id: uuid.UUID, body: TemplateIn, admin: CurrentAdmin, db: DbSession):
    return invoice_templates.update(db, admin, template_id, body.name, body.design)


@router.delete("/templates/{template_id}", status_code=204, dependencies=[require_permission("finance.edit")])
def delete_template(template_id: uuid.UUID, admin: CurrentAdmin, db: DbSession):
    invoice_templates.remove(db, admin, template_id)


@router.post("/preview", dependencies=[require_permission("finance.view")])
def preview(body: InvoicePreview, admin: CurrentAdmin, db: DbSession):
    return {"pages": invoices.preview(db, admin, body)}


@router.get("/order/{order_id}", dependencies=[require_permission("finance.view")])
def order_invoice(order_id: uuid.UUID, admin: CurrentAdmin, db: DbSession):
    return invoices.for_order(db, admin, order_id)


@router.post("", status_code=201, dependencies=[require_permission("finance.edit")])
def create_invoice(body: InvoiceCreate, admin: CurrentAdmin, db: DbSession):
    return invoices.create(db, admin, body)


@router.get("/{quote_id}", dependencies=[require_permission("finance.view")])
def invoice(quote_id: uuid.UUID, _: CurrentAdmin, db: DbSession):
    return invoices.get(db, quote_id)


@router.get("/{quote_id}/pdf", dependencies=[require_permission("finance.view")])
def invoice_pdf(quote_id: uuid.UUID, _: CurrentAdmin, db: DbSession):
    invoices.get(db, quote_id)
    quote = db.get(Quote, quote_id)
    return pdf_response(*invoices.pdf(db, db.get(Order, quote.order_id), quote))


def pdf_response(name: str, data: bytes) -> Response:
    headers = {"Content-Disposition": f'attachment; filename="{name}"', "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff"}
    return Response(data, media_type="application/pdf", headers=headers)


@router.post("/{quote_id}/send", dependencies=[require_permission("finance.edit")])
def send_invoice(quote_id: uuid.UUID, body: InvoiceSend, admin: CurrentAdmin, db: DbSession):
    return invoices.send(db, admin, quote_id, body.request_id)
