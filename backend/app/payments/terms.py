"""Payment terms: clients pay half before the work starts and half once it is finished."""

from decimal import Decimal


def document_kind(q):
    if q.payment_status == "paid":
        return "receipt"
    if getattr(q, "accepted_at", None) is None and q.payment_status in {"unpaid", "superseded"}:
        return "quotation"
    return "invoice"


def quote_cents(q, stage):
    total = int(q.amount * 100)
    return (total + 1) // 2 if stage == "deposit" else total // 2 if stage == "balance" else total


def _money(q, stage):
    return f"{Decimal(quote_cents(q, stage)) / 100:.2f}"


def next_payment(q, order_stage):
    """The payment the client makes next, or None when nothing is owed. `later` is what is left after it."""
    if q is None or q.payment_status not in {"unpaid", "deposit_paid"}:
        return None
    finished = order_stage == "awaiting_payment"
    if q.payment_status == "deposit_paid":
        stage, payable = "balance", finished
    else:
        # Finished work with nothing paid yet is charged in full.
        stage = "deposit" if q.payment_plan == "split" and not finished else "full"
        payable = True
    if document_kind(q) == "quotation":
        payable = False
    return {
        "stage": stage,
        "amount": _money(q, stage),
        "later": _money(q, "balance") if stage == "deposit" else None,
        "payable": payable,
    }
