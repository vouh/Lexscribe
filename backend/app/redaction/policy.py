"""Suggested categories require explicit admin approval against client instructions."""

from app.core.errors import Conflict
from app.redaction import SPAN_PATTERN, TAG_PATTERN


def suggested_categories(case_type):
    case = str(getattr(case_type, "value", case_type))
    categories = ["SSN", "DL", "PASSPORT", "TAXID", "FINANCIAL", "DOB", "ADDRESS", "OTHER"]
    if case in {"juvenile", "parental_rights", "termination"}:
        categories.append("MINOR")
    return categories


def require_approved_spans(order, segments):
    if not order.redaction_policy_approved or order.redaction_categories is None:
        raise Conflict("An admin must confirm the client’s redaction categories first", code="REDACTION_POLICY_REQUIRED")
    allowed = set(order.redaction_categories)
    for seg in segments:
        for marker in TAG_PATTERN.finditer(seg.text or ""):
            span = SPAN_PATTERN.match(seg.text, marker.start())
            if not span or not span[2].strip() or "{{SENS:" in span[2]:
                raise Conflict("Review each sensitive tag as a complete selected span", code="INVALID_SENSITIVE_SPAN")
            if marker[1] not in allowed:
                raise Conflict("A tagged category is outside the approved policy", code="REDACTION_POLICY_MISMATCH")
