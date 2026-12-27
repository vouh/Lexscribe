"""Order state machine (ops plan v1.1 §03). The only place an order's status changes."""

from app.core.errors import InvalidTransition
from app.models import Order
from app.models.enums import OrderStatus as S

TRANSITIONS: dict[S, frozenset[S]] = {
    S.ORDER_RECEIVED: frozenset({S.INTAKE_REVIEW}),
    S.INTAKE_REVIEW: frozenset({S.ELIGIBILITY_CHECK}),
    S.ELIGIBILITY_CHECK: frozenset({S.ASSIGNED}),
    S.ASSIGNED: frozenset({S.DRAFT_IN_PROGRESS, S.ELIGIBILITY_CHECK}),
    S.DRAFT_IN_PROGRESS: frozenset({S.VERIFICATION, S.ELIGIBILITY_CHECK}),
    S.VERIFICATION: frozenset({S.INDEPENDENT_QA}),
    S.INDEPENDENT_QA: frozenset({S.REWORK_REQUIRED, S.APPROVED_FOR_DELIVERY}),
    S.REWORK_REQUIRED: frozenset({S.INDEPENDENT_QA}),
    S.APPROVED_FOR_DELIVERY: frozenset({S.DELIVERED}),
    S.DELIVERED: frozenset({S.SETTLEMENT_ELIGIBLE, S.REWORK_REQUIRED}),
    S.SETTLEMENT_ELIGIBLE: frozenset({S.REWORK_REQUIRED}),
}


def can_transition(current: S, target: S) -> bool:
    return target in TRANSITIONS[current]


def transition(order: Order, target: S) -> S:
    """Move the order to target or raise. Returns the previous status for the audit entry."""
    previous = order.status
    if not can_transition(previous, target):
        raise InvalidTransition(f"Order {order.reference} cannot move from {previous} to {target}")
    order.status = target
    return previous
