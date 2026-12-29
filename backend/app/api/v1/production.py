"""Connected client ordering and administrator production review."""

import json
import uuid
from pathlib import PurePath
from typing import Annotated, Literal
from urllib.parse import quote, unquote

import stripe
from fastapi import APIRouter, Depends, Header, Request
from fastapi.concurrency import run_in_threadpool
from fastapi.responses import Response
from pydantic import BaseModel, Field
from sqlalchemy import select

from app import audit
from app.core.config import get_settings
from app.core.errors import Conflict, DomainError, Forbidden, NotFound
from app.models import Order
from app.models.enums import ClearanceLevel, TranscriptType, UserRole, UserStatus, VerificationStatus
from app.models.production import DeliveryVersion, DeliveryVolume, Quote, RevisionRequest
from app.payments.checkout import checkout, confirm_payment, simulate_payment, simulating
from app.payments.events import handle_event
from app.payments.terms import next_payment
from app.schemas.production import (
    IntakeIn,
    QuoteDecision,
    RedactionDecision,
    RevisionDecision,
    RevisionIn,
    UploadIn,
)
from app.security.rbac import CurrentAdmin, CurrentUser, CurrentWorker, DbSession, require_permission
from app.services import access, delivery, final_copy, intake, reviews, stages, uploads, worker_ratings

router = APIRouter(tags=["production"])


async def _small_body(request: Request) -> bytes:
    data = bytearray()
    async for chunk in request.stream():
        data += chunk
        if len(data) > final_copy.MAX_FILE:
            raise DomainError("Each file must be 10 MB or smaller", code="FILE_TOO_LARGE")
    return bytes(data)


@router.post("/admin/assessments/from-rules", status_code=201, dependencies=[require_permission("assessments.edit")])
def generate_rule_training(admin: CurrentAdmin, db: DbSession):
    from app.services.rule_training import create_bank

    return create_bank(db, admin)


@router.get("/admin/production-readiness", dependencies=[require_permission("dashboard.view")])
def production_readiness(admin: CurrentAdmin, db: DbSession):
    import shutil

    from app.security.signing import r2_configured
    from app.services.commercial_settings import client_audio_minute_rate

    settings = get_settings()
    return {
        "checks": [
            {"name": "Private file storage credentials", "configured": r2_configured()},
            {"name": "Virus scanner address", "configured": bool(settings.clamav_host)},
            {"name": "Audio duration tool", "configured": shutil.which("ffprobe") is not None},
            {"name": "Stripe server key", "configured": bool(settings.stripe_secret_key)},
            {"name": "Stripe signed webhook", "configured": bool(settings.stripe_webhook_secret)},
            {"name": "Email service", "configured": bool(settings.resend_api_key)},
            {"name": "Client base price", "configured": bool(client_audio_minute_rate(db))},
            {
                "name": "Approved expert confidentiality agreement",
                "configured": worker_agreement(admin, db) is not None,
            },
        ],
        "automatic_deletion_enabled": False,
        "certified_delivery_enabled": False,
        "note": "Configuration checks do not test service connectivity. Confirm storage encryption, backups, HTTPS and the retention policy before live launch.",
    }


@router.get("/admin/redactions", dependencies=[require_permission("qa.view")])
def redaction_queue(admin: CurrentAdmin, db: DbSession):
    from app.models import Assignment, RedactionRequest
    from app.models.enums import AssignmentStatus
    from app.services import redaction_workflow

    rows = db.execute(
        select(RedactionRequest, Order)
        .join(Order, Order.id == RedactionRequest.order_id)
        .order_by(RedactionRequest.created_at.desc())
    )
    result, seen = [], set()
    for request, order in rows:
        if order.id in seen:
            continue
        seen.add(order.id)
        assignment = db.scalar(
            select(Assignment)
            .where(
                Assignment.order_id == order.id,
                Assignment.status.in_(
                    [
                        AssignmentStatus.IN_PROGRESS,
                        AssignmentStatus.RETURNED,
                        AssignmentStatus.SUBMITTED_QA,
                        AssignmentStatus.COMPLETED,
                    ]
                ),
            )
            .order_by(Assignment.created_at.desc())
            .limit(1)
        )
        if assignment:
            status = redaction_workflow.get_status(db, admin, assignment.id)
            result.append(
                {
                    **status,
                    "assignment_id": str(assignment.id),
                    "reference": order.reference,
                    "matter_name": order.matter_name,
                    "source_current": request.source_hash == redaction_workflow.current_hash(db, order),
                }
            )
    return result


@router.post("/admin/redactions/{assignment_id}/decide", dependencies=[require_permission("qa.approve")])
def admin_redaction_decide(
    assignment_id: uuid.UUID, body: RedactionDecision, admin: CurrentAdmin, db: DbSession
):
    from app.services import redaction_workflow

    return redaction_workflow.decide(
        db,
        admin,
        assignment_id,
        approve=body.approve,
        notes=body.notes,
        include_timestamps=body.include_timestamps,
    )


class AgreementAcceptance(BaseModel):
    resource_id: uuid.UUID
    version: str
    accepted: bool


class WorkerRatingIn(BaseModel):
    stars: int = Field(ge=1, le=5)
    comment: str = Field(default="", max_length=2000)


class WorkerQualification(BaseModel):
    verification_status: VerificationStatus
    clearance_level: ClearanceLevel
    jurisdictions: list[Literal["Texas"]] = Field(default_factory=list)
    transcript_types: list[TranscriptType] = Field(default_factory=list)
    review_notes: str = Field(min_length=5, max_length=2000)
    csr_eligible: bool | None = None


@router.get("/admin/workers", dependencies=[require_permission("workers.view")])
def worker_qualifications(admin: CurrentAdmin, db: DbSession):
    from app.models import User, WorkerProfile

    rows = db.execute(select(User, WorkerProfile).join(WorkerProfile, WorkerProfile.user_id == User.id))
    return [
        {
            "id": str(u.id),
            "name": u.full_name,
            "email": u.email,
            "role": u.role.value,
            "skills": p.skills,
            "certifications": p.certifications,
            "csr_number": p.csr_number,
            "csr_eligible": p.csr_eligible,
            "assessment_passed_at": p.last_assessment_passed_at,
            "verification_status": p.verification_status.value,
            "clearance_level": p.clearance_level.value,
            "jurisdictions": p.jurisdictions,
            "transcript_types": p.transcript_types,
            "nda_signed": p.nda_signed_at is not None,
            "onboarding_passed": p.onboarding_test_passed_at is not None,
            "quality": reviews.quality_for(db, u).model_dump(),
        }
        for u, p in rows
        if u.role in {UserRole.TRANSCRIBER, UserRole.PROOFREADER, UserRole.CERTIFIER} and u.status != UserStatus.DELETED
    ]


class WorkerQualityIn(BaseModel):
    tier: Literal["provisional", "C", "B", "A", "S"] | None


@router.put("/admin/workers/{worker_id}/quality-tier", dependencies=[require_permission("workers.edit")])
def assign_worker_quality(worker_id: uuid.UUID, body: WorkerQualityIn, admin: CurrentAdmin, db: DbSession):
    from app.models import User, WorkerProfile

    user, profile = db.get(User, worker_id), db.get(WorkerProfile, worker_id)
    if user is None or profile is None or user.status == UserStatus.DELETED or user.role not in {UserRole.TRANSCRIBER, UserRole.PROOFREADER, UserRole.CERTIFIER}:
        raise NotFound("Expert not found")
    before = profile.quality_tier_override
    if before != body.tier:
        profile.quality_tier_override = body.tier
        audit.record(db, actor_id=admin.id, action="worker.quality_assigned", entity_type="user", entity_id=user.id,
                     meta={"account_name": user.full_name, "before": before, "after": body.tier or "automatic"})
        db.commit()
    return reviews.quality_for(db, user)


@router.get("/admin/worker-reviews", dependencies=[require_permission("workers.view")])
def worker_reviews(admin: CurrentAdmin, db: DbSession):
    return worker_ratings.overview(db)


@router.post("/admin/workers/{worker_id}/reviews", status_code=201, dependencies=[require_permission("workers.edit")])
def review_worker(worker_id: uuid.UUID, body: WorkerRatingIn, admin: CurrentAdmin, db: DbSession):
    worker_ratings.rate(db, admin, worker_id, body.stars, body.comment)
    return {"saved": True}


@router.delete("/admin/worker-reviews/{rating_id}", dependencies=[require_permission("workers.edit")])
def remove_worker_review(rating_id: uuid.UUID, admin: CurrentAdmin, db: DbSession):
    worker_ratings.remove(db, admin, rating_id)
    return {"removed": True}


@router.put("/admin/workers/{worker_id}/qualification", dependencies=[require_permission("workers.edit")])
def qualify_worker(worker_id: uuid.UUID, body: WorkerQualification, admin: CurrentAdmin, db: DbSession):
    from app.models import WorkerProfile

    profile = db.get(WorkerProfile, worker_id)
    if profile is None:
        raise NotFound("Expert profile not found")
    if body.csr_eligible and not profile.csr_number:
        raise Conflict("The expert must enter their Texas CSR number before it can be verified")
    if body.csr_eligible is not None:
        profile.csr_eligible = body.csr_eligible
    profile.verification_status = body.verification_status
    profile.clearance_level = body.clearance_level
    profile.jurisdictions = sorted(set(body.jurisdictions))
    profile.transcript_types = sorted({t.value for t in body.transcript_types})
    audit.record(
        db,
        actor_id=admin.id,
        action="worker.qualification_reviewed",
        entity_type="worker_profile",
        entity_id=worker_id,
        meta=body.model_dump(mode="json"),
    )
    db.commit()
    return {"saved": True}


@router.get("/worker/confidentiality-agreement")
def worker_agreement(worker: CurrentWorker, db: DbSession):
    import hashlib

    from app.models import ResourceNote

    note = db.scalar(
        select(ResourceNote)
        .where(ResourceNote.category == "nda", ResourceNote.is_published == True, ResourceNote.audience == "worker")
        .order_by(ResourceNote.created_at.desc())
        .limit(1)
    )
    if note is None:
        return None
    return {
        "id": str(note.id),
        "title": note.title,
        "body": note.body,
        "version": hashlib.sha256(note.body.encode()).hexdigest(),
    }


@router.post("/worker/confidentiality-agreement")
def accept_agreement(body: AgreementAcceptance, worker: CurrentWorker, db: DbSession):
    from datetime import UTC, datetime

    from app.models import WorkerProfile

    agreement = worker_agreement(worker, db)
    if (
        not body.accepted
        or agreement is None
        or agreement["id"] != str(body.resource_id)
        or agreement["version"] != body.version
    ):
        raise Conflict("Read and accept the current published confidentiality agreement")
    profile = db.get(WorkerProfile, worker.id)
    if profile is None:
        raise Conflict("Complete your expert profile first")
    profile.nda_signed_at = datetime.now(UTC)
    audit.record(
        db,
        actor_id=worker.id,
        action="worker.nda_accepted",
        entity_type="resource_note",
        entity_id=body.resource_id,
        meta={"version": body.version, "agreement": agreement["body"]},
    )
    db.commit()
    return {"accepted": True}


def _for_staff(db, user, order: dict) -> dict:
    return order if access.can(db, user, *access.PRICES) else access.hide_order_prices(order)


def require_client(user):
    if user.role != UserRole.CLIENT:
        raise Forbidden("Client access only")


def require_buyer(db, user, order_id):
    """The client, or a super admin testing with an order they placed themselves."""
    if user.role == UserRole.SUPER_ADMIN:
        if intake.owned_order(db, user, order_id).client_id != user.id:
            raise Forbidden("You can only do this on orders you placed yourself")
        return
    require_client(user)


def require_payer(db, user, order_id):
    # A pretend payment takes no money, so a super admin can test it on any order.
    if not (user.role == UserRole.SUPER_ADMIN and simulating()):
        require_buyer(db, user, order_id)


@router.post("/public/estimate")
def estimate(body: IntakeIn, db: DbSession):
    return intake.estimate(db, body)


@router.get("/public/samples/{format}.pdf")
def sample_document(format: str):
    from app.documents.samples import sample_pdf

    return Response(
        sample_pdf(format),
        media_type="application/pdf",
        headers={"Content-Disposition": f'inline; filename="{format}-sample.pdf"'},
    )


@router.get("/client/orders")
def orders(user: CurrentUser, db: DbSession):
    query = select(Order).order_by(Order.created_at.desc())
    # Super admins may open the client dashboard read-only and see every order, as on /client/deliveries.
    if user.role != UserRole.SUPER_ADMIN:
        require_client(user)
        query = query.where(Order.client_id == user.id)
    return [intake.order_out(db, o) for o in db.scalars(query) if not intake.hidden_admin_draft(db, o)]


@router.post("/client/orders", status_code=201)
def new_order(body: IntakeIn, user: CurrentUser, db: DbSession):
    return intake.order_out(db, intake.create_order(db, user, body), include_intake=True)


@router.get("/client/orders/{order_id}")
def order_detail(order_id: uuid.UUID, user: CurrentUser, db: DbSession):
    order = intake.owned_order(db, user, order_id)
    result = intake.order_out(db, order, include_intake=True)
    result["deliveries"] = intake.deliveries_out(db, order, pushed_only=user.role == UserRole.CLIENT) if stages.client_can_open(db, order) else []
    result["timeline"] = intake.client_timeline(db, order)
    result["revisions"] = [
        {"id": str(r.id), "reason": r.reason, "status": r.status, "decision_notes": r.decision_notes}
        for r in db.scalars(select(RevisionRequest).where(RevisionRequest.order_id == order.id))
    ]
    return result if user.role == UserRole.CLIENT else _for_staff(db, user, result)


@router.post("/client/orders/{order_id}/uploads", status_code=201)
def start_upload(order_id: uuid.UUID, body: UploadIn, user: CurrentUser, db: DbSession):
    require_buyer(db, user, order_id)
    return uploads.initiate(db, user, intake.owned_order(db, user, order_id, lock=True), body)


@router.post("/client/orders/{order_id}/uploads/{media_id}/complete")
def finish_upload(order_id: uuid.UUID, media_id: uuid.UUID, user: CurrentUser, db: DbSession):
    require_buyer(db, user, order_id)
    return uploads.complete(db, user, intake.owned_order(db, user, order_id, lock=True), media_id)


@router.get("/client/orders/{order_id}/uploads/{media_id}/play")
def play_upload(order_id: uuid.UUID, media_id: uuid.UUID, user: CurrentUser, db: DbSession):
    return uploads.play(db, user, intake.owned_order(db, user, order_id), media_id)


@router.get("/client/orders/{order_id}/uploads/{media_id}/view")
def view_upload(order_id: uuid.UUID, media_id: uuid.UUID, user: CurrentUser, db: DbSession):
    data, mime = uploads.view(db, user, intake.owned_order(db, user, order_id), media_id)
    headers = {"Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff", "Content-Disposition": "attachment"}
    return Response(data, media_type=mime, headers=headers)


@router.post("/client/orders/{order_id}/checkout")
def pay(order_id: uuid.UUID, user: CurrentUser, db: DbSession):
    require_payer(db, user, order_id)
    return checkout(db, user, order_id)


class QuotationAcceptance(BaseModel):
    quote_id: uuid.UUID


@router.post("/client/orders/{order_id}/accept-quotation")
def accept_quotation(order_id: uuid.UUID, body: QuotationAcceptance, user: CurrentUser, db: DbSession):
    require_buyer(db, user, order_id)
    q = intake.accept_quote(db, user, order_id, body.quote_id)
    return intake.quote_out(q, next_payment(q, stages.current(db, intake.owned_order(db, user, order_id), q)))


@router.post("/client/orders/{order_id}/confirm-payment")
def check_payment(order_id: uuid.UUID, user: CurrentUser, db: DbSession):
    require_payer(db, user, order_id)
    return confirm_payment(db, user, order_id)


@router.post("/client/orders/{order_id}/simulate-payment", status_code=204)
def pretend_to_pay(order_id: uuid.UUID, user: CurrentUser, db: DbSession):
    require_payer(db, user, order_id)
    simulate_payment(db, user, order_id)


@router.delete("/client/orders/{order_id}/uploads/{media_id}")
def discard_upload(order_id: uuid.UUID, media_id: uuid.UUID, user: CurrentUser, db: DbSession):
    require_buyer(db, user, order_id)
    return uploads.discard(db, user, intake.owned_order(db, user, order_id, lock=True), media_id)


@router.post("/payments/stripe/webhook")
async def webhook(request: Request, db: DbSession):
    settings = get_settings()
    if not settings.stripe_webhook_secret:
        raise Conflict("Stripe webhook is not configured")
    raw = await request.body()
    try:
        stripe.Webhook.construct_event(
            raw, request.headers.get("stripe-signature", ""), settings.stripe_webhook_secret
        )
    except (ValueError, stripe.SignatureVerificationError):
        raise DomainError("Invalid webhook signature", code="INVALID_SIGNATURE")
    # The signature is verified above. Plain data, because Stripe's own objects are not dictionaries.
    return await run_in_threadpool(handle_event, db, json.loads(raw))


@router.get("/client/orders/{order_id}/invoice")
def invoice(order_id: uuid.UUID, user: CurrentUser, db: DbSession):
    from app.models import User
    from app.services.invoices import number

    order = intake.owned_order(db, user, order_id, needs=("finance.view", "orders.quote"))
    q = (
        db.get(Quote, order.accepted_quote_id)
        if order.accepted_quote_id
        else intake.latest_quote(db, order.id)
    )
    if not intake.reviewed_quote(q):
        raise NotFound("No quote has been issued")
    return {
        "reference": order.reference,
        "client": db.get(User, order.client_id).full_name,
        "order_name": order.matter_name,
        "invoice_number": number(order, q),
        "description": (q.breakdown or {}).get("invoice", {}).get("description") or (q.breakdown or {}).get("reason"),
        "issued_at": q.created_at,
        "quote": intake.quote_out(q, next_payment(q, stages.current(db, order, q))),
        "receipt": q.payment_status == "paid",
    }


@router.get("/client/orders/{order_id}/invoice/pdf")
def invoice_file(order_id: uuid.UUID, user: CurrentUser, db: DbSession):
    from app.api.v1.invoices import pdf_response
    from app.services import invoices

    order = intake.owned_order(db, user, order_id, needs=("finance.view", "orders.quote"))
    q = invoices.current(db, order)
    if not intake.reviewed_quote(q):
        raise NotFound("No quote has been issued")
    return pdf_response(*invoices.pdf(db, order, q))


def _open_version(db, user, order_id, version_id):
    """A version this person may open: admins any, clients only what was pushed to them and is finalised."""
    order = intake.owned_order(db, user, order_id)
    version = db.get(DeliveryVersion, version_id)
    if not version or version.order_id != order.id:
        raise NotFound("Delivery not found")
    if user.role == UserRole.CLIENT and version.pushed_at is None:
        raise NotFound("Delivery not found")
    if user.role == UserRole.CLIENT and not stages.client_can_open(db, order):
        raise Conflict("This transcript is not open for download yet.", code="NOT_FINALISED")
    return order, version


@router.get("/client/orders/{order_id}/deliveries/{version_id}/attachments/{attachment_id}")
def download_attachment(
    order_id: uuid.UUID, version_id: uuid.UUID, attachment_id: uuid.UUID, user: CurrentUser, db: DbSession
):
    _, version = _open_version(db, user, order_id, version_id)
    row = final_copy.find(db, version.id, attachment_id)
    audit.record(
        db, actor_id=user.id, action="delivery.downloaded", entity_type="delivery_version", entity_id=version.id,
        meta={"attachment_id": str(row.id)},
    )  # fmt: skip
    db.commit()
    return Response(
        row.data,
        media_type=final_copy.MIMES[PurePath(row.name).suffix.lower()],
        headers={
            "Content-Disposition": f"attachment; filename*=UTF-8''{quote(row.name)}",
            "Cache-Control": "private, no-store",
            "X-Content-Type-Options": "nosniff",
        },
    )


@router.post("/admin/orders/{order_id}/deliveries/{version_id}/attachments", status_code=201, dependencies=[require_permission("orders.send")])
def attach_file(
    order_id: uuid.UUID,
    version_id: uuid.UUID,
    admin: CurrentAdmin,
    db: DbSession,
    x_file_name: Annotated[str, Header(max_length=1000)],
    data: Annotated[bytes, Depends(_small_body)],
):
    """The file is the request body; its name travels URL-encoded in a header."""
    order = intake.owned_order(db, admin, order_id, lock=True)
    final_copy.attach(db, admin, order, version_id, unquote(x_file_name), data)
    return intake.deliveries_out(db, order)[0]


@router.delete("/admin/orders/{order_id}/deliveries/{version_id}/attachments/{attachment_id}", dependencies=[require_permission("orders.send")])
def detach_file(
    order_id: uuid.UUID, version_id: uuid.UUID, attachment_id: uuid.UUID, admin: CurrentAdmin, db: DbSession
):
    order = intake.owned_order(db, admin, order_id, lock=True)
    final_copy.detach(db, admin, order, version_id, attachment_id)
    return intake.deliveries_out(db, order)[0]


@router.post("/admin/orders/{order_id}/email-final", dependencies=[require_permission("orders.send")])
def email_final_copy(order_id: uuid.UUID, admin: CurrentAdmin, db: DbSession):
    final_copy.email_again(db, admin, intake.owned_order(db, admin, order_id, lock=True))
    return {"queued": True}


@router.get("/client/orders/{order_id}/deliveries/{version_id}/{format}")
def download(
    order_id: uuid.UUID,
    version_id: uuid.UUID,
    format: str,
    user: CurrentUser,
    db: DbSession,
    redacted: bool = False,
    volume: int | None = None,
    view: bool = False,
):
    if format not in {"pdf", "docx"}:
        raise NotFound("Delivery not found")
    order, version = _open_version(db, user, order_id, version_id)
    source = version
    if volume is not None:
        source = db.scalar(
            select(DeliveryVolume).where(DeliveryVolume.delivery_id == version.id, DeliveryVolume.number == volume)
        )
        if source is None:
            raise NotFound("Volume not found")
    data = getattr(source, ("redacted_" if redacted else "") + format)
    if data is None:
        raise NotFound("No approved redacted copy exists" if redacted else "This delivery has no file of that type")
    audit.record(
        db,
        actor_id=user.id,
        action="delivery.viewed" if view else "delivery.downloaded",
        entity_type="delivery_version",
        entity_id=version.id,
        meta={"format": format, "redacted": redacted, "volume": volume},
    )
    db.commit()
    mime = (
        "application/pdf"
        if format == "pdf"
        else "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
    )
    return Response(
        data,
        media_type=mime,
        headers={
            "Content-Disposition": f'attachment; filename="{order.reference}-v{version.version}{f'-vol{volume}' if volume else ''}{'-redacted' if redacted else ''}.{format}"',
            "Cache-Control": "private, no-store",
        },
    )


@router.post("/client/orders/{order_id}/revisions", status_code=201)
def request_revision(order_id: uuid.UUID, body: RevisionIn, user: CurrentUser, db: DbSession):
    require_client(user)
    order = intake.owned_order(db, user, order_id, lock=True)
    revision = delivery.request_revision(db, user, order, body.reason)
    return {"id": str(revision.id), "status": revision.status}


@router.get("/admin/orders", dependencies=[require_permission("orders.view")])
def admin_orders(admin: CurrentAdmin, db: DbSession):
    prices = access.can(db, admin, *access.PRICES)
    return [
        intake.order_out(db, o, include_intake=True) if prices else access.hide_order_prices(intake.order_out(db, o, include_intake=True))
        for o in db.scalars(select(Order).order_by(Order.created_at.desc()))
    ]


@router.post("/admin/orders/{order_id}/quote", dependencies=[require_permission("orders.quote")])
def issue_quote(order_id: uuid.UUID, body: QuoteDecision, admin: CurrentAdmin, db: DbSession):
    return intake.quote_out(
        intake.issue_quote(db, admin, intake.owned_order(db, admin, order_id, lock=True), body)
    )


class StageIn(BaseModel):
    stage: Literal["pending", "review", "accepted", "in_progress", "qa", "completed", "awaiting_payment", "finalised"]


class DownloadIn(BaseModel):
    mode: Literal["auto", "on", "off"]


@router.put("/admin/orders/{order_id}/client-download", status_code=204, dependencies=[require_permission("orders.send")])
def set_client_download(order_id: uuid.UUID, body: DownloadIn, admin: CurrentAdmin, db: DbSession):
    stages.set_download(db, admin, intake.owned_order(db, admin, order_id, lock=True), body.mode)


@router.put("/admin/orders/{order_id}/stage", dependencies=[require_permission("orders.edit")])
def set_order_stage(order_id: uuid.UUID, body: StageIn, admin: CurrentAdmin, db: DbSession):
    order = intake.owned_order(db, admin, order_id, lock=True)
    stages.set_stage(db, admin, order, body.stage)
    return _for_staff(db, admin, intake.order_out(db, order))


@router.post("/admin/orders/{order_id}/push", dependencies=[require_permission("orders.send")])
def push_to_client(order_id: uuid.UUID, admin: CurrentAdmin, db: DbSession):
    order = intake.owned_order(db, admin, order_id, lock=True)
    stages.push(db, admin, order)
    return _for_staff(db, admin, intake.order_out(db, order))


@router.post("/admin/orders/{order_id}/approve-intake", dependencies=[require_permission("orders.edit")])
def approve_intake(order_id: uuid.UUID, admin: CurrentAdmin, db: DbSession):
    order = intake.owned_order(db, admin, order_id, lock=True)
    intake.review_intake(db, admin, order)
    return _for_staff(db, admin, intake.order_out(db, order))


@router.get("/admin/revisions", dependencies=[require_permission("orders.view", "qa.view")])
def revision_queue(admin: CurrentAdmin, db: DbSession):
    return [
        {"id": str(r.id), "order_id": str(r.order_id), "reason": r.reason, "status": r.status}
        for r in db.scalars(select(RevisionRequest).order_by(RevisionRequest.created_at.desc()))
    ]


@router.post("/admin/revisions/{revision_id}/decide", dependencies=[require_permission("orders.edit", "qa.approve")])
def revision_decide(revision_id: uuid.UUID, body: RevisionDecision, admin: CurrentAdmin, db: DbSession):
    r = delivery.decide_revision(db, admin, revision_id, body)
    return {"id": str(r.id), "status": r.status}


@router.post("/admin/payroll/release-retention", dependencies=[require_permission("finance.pay")])
def release_retention(admin: CurrentAdmin, db: DbSession):
    from app.services.wallets import release_retention

    return release_retention(db, admin)


@router.get("/client/orders/{order_id}/uploads/{media_id}/parts/{number}")
def upload_part(order_id: uuid.UUID, media_id: uuid.UUID, number: int, user: CurrentUser, db: DbSession):
    require_buyer(db,user,order_id)
    from app.services import multipart
    return multipart.part(db,intake.owned_order(db,user,order_id),media_id,number)


@router.get("/admin/production-experts", dependencies=[require_permission("orders.edit"),require_permission("orders.files")])
def production_experts(_: CurrentAdmin, db: DbSession):
    from app.models import User, WorkerProfile
    return [{"id":str(u.id),"name":u.full_name} for u in db.scalars(select(User).join(WorkerProfile,WorkerProfile.user_id==User.id).where(User.status==UserStatus.ACTIVE).order_by(User.full_name))]
