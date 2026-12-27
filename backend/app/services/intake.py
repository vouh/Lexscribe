"""Client-owned intake and quotations with explicit production authorization."""

import uuid
from datetime import UTC, datetime, timedelta
from decimal import ROUND_HALF_UP, Decimal

from sqlalchemy import select

from app import audit
from app.core.errors import Conflict, DomainError, Forbidden, NotFound
from app.models import GlossaryTerm, MediaFile, Order
from app.models.enums import ClearanceLevel, MediaKind, OrderStatus, ScanStatus, UserRole
from app.models.production import OrderIntake, Quote
from app.services.commercial_settings import QUOTE_RULES, client_audio_minute_rate


def owned_order(db, user, order_id, *, lock=False):
    query = select(Order).where(Order.id == order_id)
    if user.role == UserRole.CLIENT:
        query = query.where(Order.client_id == user.id)
    elif user.role not in {UserRole.ADMIN, UserRole.SUPER_ADMIN}:
        raise Forbidden("Client or administrator access required")
    order = db.scalar(query.with_for_update() if lock else query)
    if order is None:
        raise NotFound("Order not found")
    return order


def money(value):
    return Decimal(str(value)).quantize(Decimal(".01"), rounding=ROUND_HALF_UP)


def estimate(db, details):
    rate = client_audio_minute_rate(db)
    if rate is None or rate <= 0:
        raise Conflict("An administrator must configure pricing first", code="PRICING_NOT_CONFIGURED")
    if details.service == "proofreading":
        return {"bespoke": True, "reason": "Proofreading requires a separate reviewed quote"}
    rules = QUOTE_RULES
    base = rate * Decimal(rules["tier_multipliers"][details.delivery_tier.value])
    extra = rules["surcharges"]
    parts = [{"label": "Transcription", "rate": str(money(base))}]
    for label, apply, value in (
        ("Poor audio", details.audio_quality == "poor", extra["poor_audio"]),
        (
            "Additional speakers",
            details.speakers > 2,
            str(Decimal(extra["extra_speaker"]) * max(0, details.speakers - 2)),
        ),
        ("Heavy accents", details.heavy_accents, extra["heavy_accents"]),
        ("True verbatim", details.verbatim_mode.value == "true", extra["true_verbatim"]),
        ("Timestamps", details.timestamp_mode != "off", extra["timestamps"]),
    ):
        if apply:
            parts.append({"label": label, "rate": value})
    per_minute = sum(Decimal(p["rate"]) for p in parts)
    amount = money(per_minute * Decimal(details.audio_seconds) / 60)
    return {
        "bespoke": details.redacted_copy_required
        or details.language.lower() != "english"
        or bool(details.hard_deadline)
        or bool(details.multi_volume.strip()),
        "amount": str(amount),
        "currency": "USD",
        "rate_per_minute": str(per_minute),
        "audio_seconds": details.audio_seconds,
        "items": parts,
        "reason": "Redaction, language, multiple volumes or a fixed deadline requires a reviewed quote"
        if details.redacted_copy_required
        or details.language.lower() != "english"
        or details.hard_deadline
        or details.multi_volume.strip()
        else None,
    }


def create_order(db, user, body):
    if user.role != UserRole.CLIENT:
        raise Forbidden("Sign in as a client to place an order")
    order = Order(
        reference=f"LS-{datetime.now(UTC).year}-{uuid.uuid4().hex[:10].upper()}",
        client_id=user.id,
        matter_name=body.matter_name,
        transcript_type=body.transcript_type,
        case_type=body.case_type,
        delivery_tier=body.delivery_tier,
        proceeding_type=body.proceeding_type,
        verbatim_mode=body.verbatim_mode,
        timestamps_required=body.timestamp_mode != "off",
        timestamp_mode=body.timestamp_mode,
        timestamp_interval_seconds=body.timestamp_interval_seconds,
        template_options=body.template_options,
        template_version=1,
        redacted_copy_required=body.redacted_copy_required,
        required_clearance=ClearanceLevel.RESTRICTED
        if body.case_type.value in {"juvenile", "termination", "parental_rights"}
        else ClearanceLevel.CONFIDENTIAL,
        ai_authorized=body.ai_authorized,
        external_ai_authorized=body.external_ai_authorized,
        consent_version="intake-v1",
        status=OrderStatus.ORDER_RECEIVED,
        commercial_gate_required=True,
    )
    db.add(order)
    db.flush()
    db.add(OrderIntake(order_id=order.id, details=body.model_dump(mode="json")))
    seen = set()
    for term in body.glossary:
        value = term["term"].strip()
        if value in seen:
            continue
        seen.add(value)
        db.add(
            GlossaryTerm(
                order_id=order.id, term=value, expansion=term.get("expansion"), category=term.get("category")
            )
        )
    result = estimate(db, body)
    if not result["bespoke"]:
        db.add(
            Quote(
                order_id=order.id,
                amount=Decimal(result["amount"]),
                breakdown=result,
                expires_at=datetime.now(UTC) + timedelta(hours=24),
            )
        )
    audit.record(
        db,
        actor_id=user.id,
        action="order.intake_created",
        entity_type="order",
        entity_id=order.id,
        meta={"intake_version": "v1", "bespoke": result["bespoke"]},
    )
    db.commit()
    return order


def latest_quote(db, order_id):
    return db.scalar(
        select(Quote)
        .where(Quote.order_id == order_id)
        .order_by(Quote.created_at.desc(), Quote.id.desc())
        .limit(1)
    )


def quote_out(q):
    return (
        None
        if q is None
        else {
            "id": str(q.id),
            "amount": str(q.amount),
            "currency": q.currency,
            "expires_at": q.expires_at,
            "accepted_at": q.accepted_at,
            "payment_status": q.payment_status,
            "breakdown": q.breakdown,
            "payment_plan": q.payment_plan,
        }
    )


def order_out(db, order, *, include_intake=False):
    q = db.get(Quote, order.accepted_quote_id) if order.accepted_quote_id else latest_quote(db, order.id)
    media = list(
        db.scalars(
            select(MediaFile).where(
                MediaFile.order_id == order.id, MediaFile.kind != MediaKind.DISCARDED_UPLOAD
            )
        )
    )
    data = {
        "id": str(order.id),
        "reference": order.reference,
        "matter_name": order.matter_name,
        "status": order.status.value,
        "quote": quote_out(q),
        "created_at": order.created_at,
        "commercial_gate_required": order.commercial_gate_required,
        "media": [
            {
                "id": str(m.id),
                "kind": m.kind.value,
                "mime_type": m.mime_type,
                "scan_status": m.scan_status.value,
                "duration_seconds": m.duration_seconds,
                "size_bytes": m.size_bytes,
            }
            for m in media
        ],
    }
    if include_intake:
        intake = db.scalar(select(OrderIntake).where(OrderIntake.order_id == order.id))
        data["intake"] = intake.details if intake else None
    return data


def require_payment(db, order):
    if not order.commercial_gate_required:
        return
    quote = db.get(Quote, order.accepted_quote_id) if order.accepted_quote_id else None
    if quote is None or quote.payment_status not in {"paid", "secured"}:
        raise Conflict("Verified payment is required before production", code="PAYMENT_REQUIRED")
    if quote.payment_status == "secured":
        from app.payments.checkout import ensure_balance_authorized

        ensure_balance_authorized(quote)


def require_recordings(db, order):
    media = list(
        db.scalars(
            select(MediaFile).where(MediaFile.order_id == order.id, MediaFile.kind == MediaKind.ORIGINAL)
        )
    )
    if not media or any(m.scan_status != ScanStatus.CLEAN for m in media):
        raise Conflict("All recordings must pass scanning before production", code="MEDIA_NOT_READY")
    if order.commercial_gate_required:
        intake = db.scalar(select(OrderIntake).where(OrderIntake.order_id == order.id))
        if not intake or len(media) != intake.details["file_count"]:
            raise Conflict("Upload every recording declared at intake", code="MEDIA_COUNT_MISMATCH")
        duration = sum(m.duration_seconds or 0 for m in media)
        expected = intake.details.get("quoted_audio_seconds", intake.details["audio_seconds"])
        if abs(duration - expected) > max(5, expected * 0.02):
            raise Conflict(
                "Verified audio duration differs from the quote. Review and requote the order.",
                code="REQUOTE_REQUIRED",
            )


def review_intake(db, admin, order):
    from app.core import orchestration
    from app.rules.templates import resolve_template

    if order.status not in {OrderStatus.ORDER_RECEIVED, OrderStatus.INTAKE_REVIEW}:
        raise Conflict("This order has already passed intake review")
    require_payment(db, order)
    require_recordings(db, order)
    template = resolve_template(order, strict=True)
    if template["initials_required"] and order.protected_identities is None:
        raise Conflict("Confirm protected names and approved initials before assigning this order")
    from app.services.scoping import import_source, is_scoping

    if is_scoping(db, order.id):
        import_source(db, order)
    if order.status == OrderStatus.ORDER_RECEIVED:
        orchestration.transition(order, OrderStatus.INTAKE_REVIEW)
    orchestration.transition(order, OrderStatus.ELIGIBILITY_CHECK)
    audit.record(
        db, actor_id=admin.id, action="order.intake_approved", entity_type="order", entity_id=order.id
    )
    db.commit()


def issue_quote(db, admin, order, body):
    if order.status not in {OrderStatus.ORDER_RECEIVED, OrderStatus.INTAKE_REVIEW}:
        raise Conflict("Requote before production starts")
    old = db.get(Quote, order.accepted_quote_id) if order.accepted_quote_id else None
    if old and old.payment_status == "paid":
        raise Conflict("Paid orders need an agreed adjustment or refund before requoting")
    if old and old.checkout_session_id:
        from app.payments.checkout import stripe_client

        client = stripe_client()
        session = client.v1.checkout.sessions.retrieve(old.checkout_session_id)
        if session.status == "open":
            client.v1.checkout.sessions.expire(old.checkout_session_id)
        elif session.status != "expired":
            raise Conflict("Payment confirmation is pending. Resolve it before issuing another quote.")
        old.payment_status = "superseded"
    if body.amount is None:
        raise DomainError("Enter the agreed quote amount")
    quote = Quote(
        order_id=order.id,
        amount=body.amount,
        payment_plan=body.payment_plan,
        breakdown={"reviewed": True, "reason": body.reason},
        expires_at=datetime.now(UTC) + timedelta(hours=24),
    )
    db.add(quote)
    recordings = list(
        db.scalars(
            select(MediaFile).where(MediaFile.order_id == order.id, MediaFile.kind == MediaKind.ORIGINAL)
        )
    )
    record = db.scalar(select(OrderIntake).where(OrderIntake.order_id == order.id))
    if (
        record
        and len(recordings) == record.details["file_count"]
        and all(m.scan_status == ScanStatus.CLEAN and m.duration_seconds for m in recordings)
    ):
        measured = sum(m.duration_seconds for m in recordings)
        record.details = {**record.details, "quoted_audio_seconds": measured}
        quote.breakdown = {**quote.breakdown, "audio_seconds": measured}
    order.accepted_quote_id = None
    audit.record(
        db,
        actor_id=admin.id,
        action="quote.issued",
        entity_type="order",
        entity_id=order.id,
        meta={"amount": str(body.amount), "reason": body.reason},
    )
    db.commit()
    return quote
