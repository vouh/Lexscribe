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
    version_id = waiting_to_push(db, order)
    if version_id is None:
        return False
    db.get(DeliveryVersion, version_id).pushed_at = datetime.now(UTC)
    db.flush()
    return True


def push(db, admin, order: Order) -> None:
    """Give the client the finished transcript. They can open it at once, or after paying if money is owed."""
    from app.services.intake import company_owned

    if company_owned(db, order):
        raise Conflict("LexScribe tasks belong to the company and cannot be sent to a client")
    if not has_transcript(db, order):
        raise Conflict("There is no finished transcript to push yet", code="NO_TRANSCRIPT")
    if not _mark_pushed(db, order):
        raise Conflict("The client already has this transcript", code="ALREADY_PUSHED")
    quote = quote_for(db, order)
    stage = _after_push(quote)
    order.stage_override = order.stage_override_for = None
    if current(db, order, quote) != stage:
        order.stage_override, order.stage_override_for = stage, _situation(order, quote)
    audit.record(
        db, actor_id=admin.id, action="delivery.pushed", entity_type="order", entity_id=order.id, meta={"stage": LABELS[stage]}
    )  # fmt: skip
    db.commit()


def has_transcript(db, order: Order) -> bool:
    return (
        db.scalar(select(DeliveryVersion.id).where(DeliveryVersion.order_id == order.id).limit(1)) is not None
    )


def client_can_open(db, order: Order) -> bool:
    """Clients preview and download only finalised work. A revision keeps the version they already had open."""
    from app.services.intake import company_owned

    if company_owned(db, order):
        return False
    quote = quote_for(db, order)
    if quote is not None and quote.payment_status != "paid":
        return False
    return (
        current(db, order) == "finalised"
        or db.scalar(select(RevisionRequest.id).where(RevisionRequest.order_id == order.id).limit(1)) is not None
    )


def set_stage(db, admin, order: Order, stage: str) -> None:
    quote = quote_for(db, order)
    if stage == current(db, order, quote):
        return
    if stage == "finalised" and not has_transcript(db, order):
        raise Conflict("Release the transcript first. The client needs a file to download.", code="NO_TRANSCRIPT")
    if stage == "finalised" and quote is not None and quote.payment_status != "paid":
        raise Conflict("The outstanding balance must be paid before the transcript can be opened.", code="PAYMENT_REQUIRED")
    if stage == "finalised":
        _mark_pushed(db, order)
    order.stage_override, order.stage_override_for = stage, _situation(order, quote)
    audit.record(
        db, actor_id=admin.id, action="order.stage_updated", entity_type="order", entity_id=order.id,
        meta={"stage": LABELS[stage], "payment": _payment(quote)},
    )  # fmt: skip
    db.commit()
