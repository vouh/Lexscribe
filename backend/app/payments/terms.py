"""Payment terms: clients pay half before the work starts and half once it is finished."""

from decimal import Decimal

from app.models.enums import OrderStatus


def quote_cents(q, stage):
    total = int(q.amount * 100)
    return (total + 1) // 2 if stage == "deposit" else total // 2 if stage == "balance" else total


def _money(q, stage):
    return f"{Decimal(quote_cents(q, stage)) / 100:.2f}"


def next_payment(q, order, order_stage):
    """The payment the client makes next, or None when nothing is owed. `later` is what is left after it."""
    if q is None or q.payment_status not in {"unpaid", "deposit_paid"}:
        return None
    finished = order_stage == "awaiting_payment"
    if q.payment_status == "deposit_paid":
        stage, payable = "balance", finished
    else:
        # Finished work with nothing paid yet is charged in full.
        stage = "deposit" if q.payment_plan == "split" and not finished else "full"
        payable = finished or order.status in {OrderStatus.ORDER_RECEIVED, OrderStatus.INTAKE_REVIEW}
    return {
        "stage": stage,
        "amount": _money(q, stage),
        "later": _money(q, "balance") if stage == "deposit" else None,
        "payable": payable,
    }
