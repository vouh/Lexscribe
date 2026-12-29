"""The eight stages admins and clients see. They follow the real workflow until an admin picks one."""

from datetime import UTC, datetime

from sqlalchemy import select

from app import audit
from app.core.errors import Conflict
from app.models import Order
from app.models.enums import OrderStatus as S
from app.models.production import DeliveryVersion, Quote, RevisionRequest

LABELS = {
    "pending": "Pending",
    "review": "Review",
    "accepted": "Accepted",
    "in_progress": "In progress",
    "qa": "QA",
    "completed": "Completed",
    "awaiting_payment": "Awaiting payment",
    "finalised": "Finalised",
}
_BY_STATUS = {
    S.ORDER_RECEIVED: "pending",
    S.INTAKE_REVIEW: "review",
    S.ELIGIBILITY_CHECK: "review",
    S.ASSIGNED: "accepted",
    S.DRAFT_IN_PROGRESS: "in_progress",
    S.VERIFICATION: "qa",
    S.INDEPENDENT_QA: "qa",
    S.REWORK_REQUIRED: "in_progress",
    S.APPROVED_FOR_DELIVERY: "completed",
}


def quote_for(db, order: Order) -> Quote | None:
    from app.services.intake import latest_quote

    return db.get(Quote, order.accepted_quote_id) if order.accepted_quote_id else latest_quote(db, order.id)


def _payment(quote: Quote | None) -> str:
    return quote.payment_status if quote else "none"


def _situation(order: Order, quote: Quote | None) -> str:
    return f"{order.status.value}:{_payment(quote)}"


def current(db, order: Order, quote: Quote | None = None) -> str:
    quote = quote or quote_for(db, order)
    # An admin's choice stands until the work or the payment moves on.
    if order.stage_override and order.stage_override_for == _situation(order, quote):
        return order.stage_override
    if order.status in _BY_STATUS:
        return _BY_STATUS[order.status]
    return _after_push(quote) if waiting_to_push(db, order) is None else "completed"


def _after_push(quote: Quote | None) -> str:
    return "finalised" if _payment(quote) in {"none", "paid"} else "awaiting_payment"


def waiting_to_push(db, order: Order):
    """Id of the newest finished transcript if the client has not been given it yet."""
    newest = db.execute(
        select(DeliveryVersion.id, DeliveryVersion.pushed_at)
        .where(DeliveryVersion.order_id == order.id)
        .order_by(DeliveryVersion.version.desc())
        .limit(1)
    ).first()
    return newest.id if newest and newest.pushed_at is None else None


def _mark_pushed(db, order: Order) -> bool:
    from app.services.certification import require as require_certificate
    from app.services.order_controls import control, require_page_clearance
    require_certificate(db, order)
    require_page_clearance(db, order)
    version_id = waiting_to_push(db, order)
    if version_id is None:
        return False
    from app.services import leads
    leads.sync_order(db, order, "delivered", f"delivery:{version_id}")
    db.get(DeliveryVersion, version_id).pushed_at = datetime.now(UTC)
    if (controls := control(db, order)) is not None:
        controls.delivery_response = controls.responded_at = None  # The answer was about the version before.
    db.flush()
    return True


def push(db, admin, order: Order) -> None:
    """Give the client the finished transcript. They can open it at once, or after paying if money is owed."""
    from app.services.intake import company_owned

    if company_owned(db, order):
        raise Conflict("LexScribe tasks belong to the company and cannot be sent to a client")
    if not has_transcript(db, order):
        raise Conflict("There is no finished transcript to push yet", code="NO_TRANSCRIPT")
    if waiting_to_push(db, order) is None:
        raise Conflict("The client already has this transcript", code="ALREADY_PUSHED")
    quote = quote_for(db, order)
    require_invoice(db, quote)
    _hand_over(db, admin, order, quote)
    db.commit()


def _hand_over(db, admin, order: Order, quote: Quote | None) -> None:
    _mark_pushed(db, order)
    stage = _after_push(quote)
    order.stage_override = order.stage_override_for = None
    if current(db, order, quote) != stage:
        order.stage_override, order.stage_override_for = stage, _situation(order, quote)
    audit.record(
        db, actor_id=admin.id, action="delivery.pushed", entity_type="order", entity_id=order.id, meta={"stage": LABELS[stage]}
    )  # fmt: skip


def invoice_attached(db, quote: Quote | None) -> bool:
    """The client has been given an invoice for this order, or has already paid one."""
    from app.services.intake import reviewed_quote
    from app.services.invoices import _delivery

    if quote is None or quote.payment_status == "superseded" or not reviewed_quote(quote):
        return False
    # A price set on the order is announced as it is issued. An invoice counts once it is sent.
    return (
        quote.payment_status != "unpaid"
        or "invoice" not in (quote.breakdown or {})
        or _delivery(db, quote.id)["status"] != "not_sent"
    )


def require_invoice(db, quote: Quote | None) -> None:
    if not invoice_attached(db, quote):
        raise Conflict("Send the client an invoice for this order first.", code="INVOICE_REQUIRED")


def set_download(db, admin, order: Order, mode: str) -> None:
    """auto: once paid. on: also before it is paid. off: the client can't see the file at all."""
    from app.services.intake import company_owned

    if company_owned(db, order):
        raise Conflict("LexScribe tasks belong to the company and have no client")
    if mode == order.client_download:
        return
    before, quote = client_can_open(db, order), quote_for(db, order)
    hand_over = mode == "on" and waiting_to_push(db, order) is not None
    if hand_over:
        require_invoice(db, quote)
    order.client_download = mode
    if hand_over:
        # The client can only download what they have been given.
        _hand_over(db, admin, order, quote)
        before = True  # handing it over already tells the client
    db.flush()
    audit.record(
        db, actor_id=admin.id, action="delivery.download_changed", entity_type="order", entity_id=order.id,
        meta={"mode": mode, "opened": not before and client_can_open(db, order)},
    )  # fmt: skip
    db.commit()


def has_transcript(db, order: Order) -> bool:
    return (
        db.scalar(select(DeliveryVersion.id).where(DeliveryVersion.order_id == order.id).limit(1)) is not None
    )


def client_can_open(db, order: Order) -> bool:
    """Clients open finalised work, unless an admin switched it on early or off. A revision keeps what was open."""
    from app.services.intake import company_owned
    from app.services.order_controls import page_blocker
    if page_blocker(db, order):
        return False
    if company_owned(db, order) or order.client_download == "off":
        return False
    if order.client_download == "on":
        return (
            db.scalar(
                select(DeliveryVersion.id)
                .where(DeliveryVersion.order_id == order.id, DeliveryVersion.pushed_at.is_not(None))
                .limit(1)
            )
            is not None
        )
    quote = quote_for(db, order)
    if quote is not None and quote.payment_status != "paid":
        return False
    return (
        current(db, order) == "finalised"
        or (not order.stage_override and _new_layout_waiting(db, order))
        or db.scalar(select(RevisionRequest.id).where(RevisionRequest.order_id == order.id).limit(1)) is not None
    )


def _new_layout_waiting(db, order: Order) -> bool:
    """A template was applied to work the client already has. They keep the earlier copy until the new one is pushed."""
    if order.status in _BY_STATUS:
        return False
    rows = db.execute(
        select(DeliveryVersion.artifacts, DeliveryVersion.pushed_at)
        .where(DeliveryVersion.order_id == order.id)
        .order_by(DeliveryVersion.version.desc())
        .limit(2)
    ).all()
    return len(rows) == 2 and rows[0].pushed_at is None and "reformats" in (rows[0].artifacts or {}) and rows[1].pushed_at is not None


def set_stage(db, admin, order: Order, stage: str) -> None:
    quote = quote_for(db, order)
    if stage == current(db, order, quote):
        return
    if stage == "finalised" and not has_transcript(db, order):
        raise Conflict("Release the transcript first. The client needs a file to download.", code="NO_TRANSCRIPT")
    if stage == "finalised" and quote is not None and quote.payment_status != "paid":
        raise Conflict("The outstanding balance must be paid before the transcript can be opened.", code="PAYMENT_REQUIRED")
    if stage in {"awaiting_payment", "finalised"}:
        require_invoice(db, quote)
        # Paying then opens the finished transcript by itself.
        _mark_pushed(db, order)
    order.stage_override, order.stage_override_for = stage, _situation(order, quote)
    audit.record(
        db, actor_id=admin.id, action="order.stage_updated", entity_type="order", entity_id=order.id,
        meta={"stage": LABELS[stage], "payment": _payment(quote)},
    )  # fmt: skip
    db.commit()
