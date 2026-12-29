"""Client-owned intake and quotations with explicit production authorization."""

import uuid
from datetime import UTC, datetime, timedelta
from decimal import ROUND_HALF_UP, Decimal

from sqlalchemy import or_, select, true

from app import audit
from app.core.errors import Conflict, DomainError, Forbidden, NotFound
from app.models import AuditLog, GlossaryTerm, MediaFile, Order
from app.models.enums import ClearanceLevel, MediaKind, OrderStatus, ScanStatus, UserRole
from app.models.production import DeliveryAttachment, DeliveryVersion, DeliveryVolume, OrderIntake, Quote
from app.services import access
from app.services.commercial_settings import client_audio_minute_rate, quote_rules


def company_owned(db, order):
    record = db.scalar(select(OrderIntake).where(OrderIntake.order_id == order.id))
    return bool(record and record.details.get("company_owned") is True)


def hidden_admin_draft(db, order):
    if company_owned(db, order):
        return True
    if order.status != OrderStatus.ORDER_RECEIVED or order.consent_version != "admin-task-v1":
        return False
    record = db.scalar(select(OrderIntake).where(OrderIntake.order_id == order.id))
    return bool(record and record.details.get("created_by_admin") is True)


def owned_order(db, user, order_id, *, lock=False, needs=("orders.view", "tasks.view", "qa.view")):
    """The client's own order, or any order for staff holding one of `needs`."""
    query = select(Order).where(Order.id == order_id)
    if user.role == UserRole.CLIENT:
        query = query.where(Order.client_id == user.id)
    elif user.role not in {UserRole.ADMIN, UserRole.SUPER_ADMIN}:
        raise Forbidden("Client or administrator access required")
    elif not access.can(db, user, *needs):
        raise Forbidden("Your role does not include orders")
    order = db.scalar(query.with_for_update() if lock else query)
    if order is None or (user.role == UserRole.CLIENT and hidden_admin_draft(db, order)):
        raise NotFound("Order not found")
    return order


def money(value):
    return Decimal(str(value)).quantize(Decimal(".01"), rounding=ROUND_HALF_UP)


def estimate(db, details):
    if details.service == "proofreading":
        return {"bespoke": True, "reason": "Work on a document is priced after we review it"}
    rate = client_audio_minute_rate(db)
    if rate is None or rate <= 0:
        # No price is guessed: an admin quotes the order by hand.
        return {"bespoke": True, "reason": "We will confirm the price for this order"}
    rules = quote_rules(db)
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
        "bespoke": details.language.lower() != "english"
        or bool(details.hard_deadline)
        or bool(details.multi_volume.strip()),
        "amount": str(amount),
        "currency": "USD",
        "rate_per_minute": str(per_minute),
        "audio_seconds": details.audio_seconds,
        "items": parts,
        "reason": "Language, multiple volumes or a fixed deadline requires a reviewed quote"
        if details.language.lower() != "english"
        or details.hard_deadline
        or details.multi_volume.strip()
        else None,
    }


def create_order(db, user, body):
    # Super admins can open the client dashboard, and test the whole process with orders of their own.
    if user.role not in {UserRole.CLIENT, UserRole.SUPER_ADMIN}:
        raise Forbidden("Sign in as a client to place an order")
    name = body.client_name.strip() or user.full_name
    body = body.model_copy(
        update={
            "client_name": name,
            "contact_email": body.contact_email.strip() or user.email,
            "billing_contact": body.billing_contact.strip() or name,
        }
    )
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
        required_clearance=ClearanceLevel.RESTRICTED
        if body.case_type.value in {"juvenile", "termination", "parental_rights"}
        else ClearanceLevel.CONFIDENTIAL,
        # Off for every new order: the client form never raises it, so an admin records the permission.
        ai_authorized=False,
        external_ai_authorized=False,
        consent_version="intake-v2",
        status=OrderStatus.ORDER_RECEIVED,
        commercial_gate_required=True,
    )
    db.add(order)
    db.flush()
    from app.services import order_controls
    order_controls.accept_terms(db, order, body.processing_terms_version)
    if body.intake_token:
        from app.services import leads
        leads.attach(db, user, body.intake_token, order)
    db.add(OrderIntake(order_id=order.id, details=body.model_dump(mode="json", exclude={"intake_token"})))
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
    audit.record(
        db,
        actor_id=user.id,
        action="order.intake_created",
        entity_type="order",
        entity_id=order.id,
        meta={"intake_version": "v1", "bespoke": True, "quote_review_required": True},
    )
    db.commit()
    return order


def latest_quote(db, order_id):
    return db.scalar(
        select(Quote)
        .where(Quote.order_id == order_id, or_(Quote.breakdown["supplement"].as_boolean().is_(None), Quote.breakdown["supplement"].as_boolean().is_(False)))
        .order_by(Quote.created_at.desc(), Quote.id.desc())
        .limit(1)
    )


def reviewed_quote(q):
    """Only admin-reviewed quotes or existing payments belong in client billing."""
    return q is not None and (bool((q.breakdown or {}).get("reviewed")) or q.payment_status in {"paid", "deposit_paid", "secured", "refunded"})


def _without_design(breakdown):
    """The invoice's layout is only needed to draw it."""
    invoice = (breakdown or {}).get("invoice")
    return {**breakdown, "invoice": {k: v for k, v in invoice.items() if k != "design"}} if invoice else breakdown


def quote_out(q, next_payment=None):
    from app.payments.terms import document_kind

    return (
        None
        if not reviewed_quote(q)
        else {
            "id": str(q.id),
            "billing_code": q.billing_code,
            "amount": str(q.amount),
            "currency": q.currency,
            "expires_at": q.expires_at,
            "accepted_at": q.accepted_at.replace(tzinfo=UTC) if q.accepted_at and q.accepted_at.tzinfo is None else q.accepted_at,
            "payment_status": q.payment_status,
            "breakdown": _without_design(q.breakdown),
            "payment_plan": q.payment_plan,
            "document_type": document_kind(q),
            "expired": document_kind(q) == "quotation" and (q.expires_at.replace(tzinfo=UTC) if q.expires_at.tzinfo is None else q.expires_at) <= datetime.now(UTC),
            "next_payment": next_payment,
        }
    )


def accept_quote(db, user, order_id, quote_id):
    """Agree to one exact saved price. Acceptance creates no payment or production approval."""
    order = owned_order(db, user, order_id, lock=True)
    current = db.get(Quote, order.accepted_quote_id) if order.accepted_quote_id else latest_quote(db, order.id)
    if current is None or current.id != quote_id or not reviewed_quote(current):
        raise Conflict("The quotation changed. Refresh and review the latest price.", code="QUOTE_CHANGED")
    quote = db.scalar(select(Quote).where(Quote.id == current.id).with_for_update().execution_options(populate_existing=True))
    if quote.payment_status in {"superseded", "refunded"}:
        raise Conflict("This quotation is no longer available.", code="QUOTE_UNAVAILABLE")
    if quote.accepted_at is not None:
        return quote  # Retrying a successful acceptance must not create another audit event.
    if quote.payment_status in {"paid", "deposit_paid", "secured"}:
        return quote  # Existing payments imply agreement; don't invent a legacy acceptance date.
    expires = quote.expires_at.replace(tzinfo=UTC) if quote.expires_at.tzinfo is None else quote.expires_at
    if expires <= datetime.now(UTC):
        raise Conflict("This quotation expired. Ask our team for a new quotation.", code="QUOTE_EXPIRED")
    from app.services import leads
    leads.sync_order(db, order, "invoice", f"accepted:{quote.id}")
    quote.accepted_at = datetime.now(UTC)
    order.accepted_quote_id = quote.id
    audit.record(db, actor_id=user.id, action="quote.accepted", entity_type="quote", entity_id=quote.id,
                 meta={"amount": str(quote.amount), "currency": quote.currency, "payment_plan": quote.payment_plan})
    db.commit()
    return quote


def order_out(db, order, *, include_intake=False):
    from app.payments.terms import next_payment
    from app.services import stages

    q = db.get(Quote, order.accepted_quote_id) if order.accepted_quote_id else latest_quote(db, order.id)
    stage = stages.current(db, order, q)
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
        "stage": stage,
        "quote": quote_out(q, next_payment(q, stage)),
        "billing_codes": list(db.scalars(select(Quote.billing_code).where(Quote.order_id == order.id,
                              or_(Quote.breakdown["reviewed"].as_boolean().is_(True), Quote.payment_status.in_(["paid", "deposit_paid", "secured", "refunded"]))))),
        "created_at": order.created_at,
        "transcript_type": order.transcript_type.value,
        "delivery_tier": order.delivery_tier.value,
        "commercial_gate_required": order.commercial_gate_required,
        "client_can_open": stages.client_can_open(db, order),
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
        # Older intakes stored the AI choices; clients never see them.
        hidden = {"ai_authorized", "external_ai_authorized"}
        data["intake"] = {k: v for k, v in intake.details.items() if k not in hidden} if intake else None
    return data


def deliveries_out(db, order, *, pushed_only=False):
    volumes = {}
    for v in db.execute(
        select(
            DeliveryVolume.delivery_id, DeliveryVolume.number, DeliveryVolume.first_page, DeliveryVolume.last_page
        )
        .join(DeliveryVersion, DeliveryVersion.id == DeliveryVolume.delivery_id)
        .where(DeliveryVersion.order_id == order.id)
        .order_by(DeliveryVolume.number)
    ):
        volumes.setdefault(v.delivery_id, []).append(
            {"number": v.number, "first_page": v.first_page, "last_page": v.last_page}
        )
    files = {}
    for a in db.execute(
        select(DeliveryAttachment.id, DeliveryAttachment.delivery_id, DeliveryAttachment.name, DeliveryAttachment.size_bytes)
        .join(DeliveryVersion, DeliveryVersion.id == DeliveryAttachment.delivery_id)
        .where(DeliveryVersion.order_id == order.id)
        .order_by(DeliveryAttachment.created_at)
    ):
        files.setdefault(a.delivery_id, []).append({"id": str(a.id), "name": a.name, "size_bytes": a.size_bytes})
    # Select columns, not entities: the frozen files are large and are not needed for a list.
    return [
        {
            "id": str(v.id),
            "version": v.version,
            "created_at": v.created_at,
            "redacted": v.redacted,
            "pushed_at": v.pushed_at,
            "emailed_at": v.emailed_at,
            "volumes": volumes.get(v.id, []),
            "attachments": files.get(v.id, []),
            "formats": [f for f in ("pdf", "docx") if f in (v.artifacts or {})] or ["pdf", "docx"],
            "template": (v.artifacts or {}).get("template"),
        }
        for v in db.execute(
            select(
                DeliveryVersion.id,
                DeliveryVersion.version,
                DeliveryVersion.created_at,
                DeliveryVersion.pushed_at,
                DeliveryVersion.emailed_at,
                DeliveryVersion.artifacts,
                DeliveryVersion.redacted_pdf.is_not(None).label("redacted"),
            )
            .where(
                DeliveryVersion.order_id == order.id,
                DeliveryVersion.pushed_at.is_not(None) if pushed_only else true(),
            )
            .order_by(DeliveryVersion.version.desc())
        )
    ]


# Only these events are shown to clients; everything else in the audit log is internal.
_CLIENT_EVENTS = {
    "order.intake_created": "Order placed",
    "quote.issued": "Quote issued",
    "quote.accepted": "Quote accepted",
    "payment.confirmed": "Payment confirmed",
    "payment.balance_captured": "Balance paid",
    "order.intake_approved": "Order approved for production",
    "transcript.submitted": "Transcript in quality review",
    "document.submitted": "Document in quality review",
    "delivery.pushed": "Transcript sent to you",
    "revision.requested": "Revision requested",
    "revision.decided": "Revision reviewed",
    "order.stage_updated": "Stage changed",
}


def client_timeline(db, order):
    from app.services.operations import order_audit_query

    query = order_audit_query(db, order).where(AuditLog.action.in_(_CLIENT_EVENTS))
    return [
        {
            "label": f"Stage changed to {row.meta['stage']}"
            if row.action == "order.stage_updated"
            else _CLIENT_EVENTS[row.action],
            "at": row.created_at,
        }
        for row, _ in db.execute(query)
    ]


def require_payment(db, order):
    if not order.commercial_gate_required:
        return
    quote = db.get(Quote, order.accepted_quote_id) if order.accepted_quote_id else None
    if quote is None or quote.payment_status not in {"paid", "secured", "deposit_paid"}:
        raise Conflict("Verified payment is required before production", code="PAYMENT_REQUIRED")
    if quote.payment_status == "secured":
        from app.payments.checkout import ensure_balance_authorized

        ensure_balance_authorized(quote)


def document_only(db, order):
    """The client sent a document to correct and no recording."""
    record = db.scalar(select(OrderIntake).where(OrderIntake.order_id == order.id))
    return bool(
        record and record.details.get("service") == "proofreading" and record.details.get("file_count") == 0
    )


def require_recordings(db, order):
    if document_only(db, order):
        documents = list(
            db.scalars(
                select(MediaFile).where(
                    MediaFile.order_id == order.id, MediaFile.kind == MediaKind.SOURCE_TRANSCRIPT
                )
            )
        )
        if not documents or any(m.scan_status != ScanStatus.CLEAN for m in documents):
            raise Conflict("The document must pass scanning before production", code="MEDIA_NOT_READY")
        return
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


def review_intake(db, admin, order, *, commit=True):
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

    # A document on its own is corrected in the file itself, so its text is not imported.
    if is_scoping(db, order.id) and not document_only(db, order):
        import_source(db, order)
    if order.status == OrderStatus.ORDER_RECEIVED:
        orchestration.transition(order, OrderStatus.INTAKE_REVIEW)
    orchestration.transition(order, OrderStatus.ELIGIBILITY_CHECK)
    audit.record(
        db, actor_id=admin.id, action="order.intake_approved", entity_type="order", entity_id=order.id
    )
    if commit:
        db.commit()


def issue_quote(db, admin, order, body, *, commit=True, audit_action="quote.issued", any_stage=False):
    if company_owned(db, order):
        raise Conflict("LexScribe tasks do not have client invoices")
    if not any_stage and order.status not in {OrderStatus.ORDER_RECEIVED, OrderStatus.INTAKE_REVIEW}:
        raise Conflict("Requote before production starts")
    old = db.get(Quote, order.accepted_quote_id) if order.accepted_quote_id else None
    if old and old.payment_status in {"paid", "secured", "deposit_paid"}:
        raise Conflict("Paid orders need an agreed adjustment or refund before requoting")
    from app.payments.checkout import is_simulated

    if old and old.payment_status == "refunded":
        pass  # Settled and returned. It stays in the records as it is.
    elif old and is_simulated(old.checkout_session_id):
        old.payment_status = "superseded"
    elif old and old.checkout_session_id:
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
        breakdown={"reviewed": True, "reason": body.reason},
        expires_at=datetime.now(UTC) + timedelta(hours=24),
    )
    db.add(quote)
    db.flush()
    from app.services import leads
    leads.sync_order(db, order, "quotation", f"quotation:{quote.id}")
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
        action=audit_action,
        entity_type="order",
        entity_id=order.id,
        meta={"amount": str(body.amount), "reason": body.reason},
    )
    if commit:
        db.commit()
    else:
        db.flush()
    return quote
