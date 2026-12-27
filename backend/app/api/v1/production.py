"""Connected client ordering and administrator production review."""

import uuid
from typing import Literal

import stripe
from fastapi import APIRouter, Request
from fastapi.responses import Response
from pydantic import BaseModel, Field
from sqlalchemy import select

from app import audit
from app.core.config import get_settings
from app.core.errors import Conflict, DomainError, Forbidden, NotFound
from app.models import Order
from app.models.enums import ClearanceLevel, TranscriptType, UserRole, VerificationStatus
from app.models.production import DeliveryVersion, Quote, RevisionRequest
from app.payments.checkout import apply_paid_session, checkout
from app.schemas.production import (
    IntakeIn,
    QuoteDecision,
    RedactionDecision,
    RevisionDecision,
    RevisionIn,
    UploadIn,
)
from app.security.rbac import CurrentAdmin, CurrentUser, CurrentWorker, DbSession
from app.services import delivery, intake, uploads

router = APIRouter(tags=["production"])


@router.post("/admin/assessments/from-rules", status_code=201)
def generate_rule_training(admin: CurrentAdmin, db: DbSession):
    from app.services.rule_training import create_bank

    return create_bank(db, admin)


@router.get("/admin/production-readiness")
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
                "name": "Approved worker confidentiality agreement",
                "configured": worker_agreement(admin, db) is not None,
            },
        ],
        "automatic_deletion_enabled": False,
        "certified_delivery_enabled": False,
        "note": "Configuration checks do not test service connectivity. Confirm storage encryption, backups, HTTPS and the retention policy before live launch.",
    }


@router.get("/admin/redactions")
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


@router.post("/admin/redactions/{assignment_id}/decide")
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


@router.get("/admin/qa-analytics")
def qa_analytics(admin: CurrentAdmin, db: DbSession):
    from app.models import Assignment, QaReview, User, WorkerProfile
    from app.models.production import FormatReport
    from app.repositories import reviews as reviews_repo
    from app.services.qa import QUALITY_WINDOW, quality_index

    workers = []
    for user, profile in db.execute(
        select(User, WorkerProfile).join(WorkerProfile, User.id == WorkerProfile.user_id)
    ):
        if user.role not in {UserRole.TRANSCRIBER, UserRole.PROOFREADER}:
            continue
        quality = quality_index(reviews_repo.recent_scores(db, user.id, QUALITY_WINDOW))
        categories = {}
        for review in db.scalars(select(QaReview).join(Assignment).where(Assignment.worker_id == user.id)):
            for category, count in (review.error_categories or {}).items():
                categories[category] = categories.get(category, 0) + count
        workers.append(
            {
                "id": str(user.id),
                "name": user.full_name,
                "score": quality.value,
                "scored_jobs": quality.scored_jobs,
                "tier": quality.tier,
                "errors": categories,
            }
        )
    reports = db.execute(
        select(FormatReport, Order.reference)
        .join(Order, Order.id == FormatReport.order_id)
        .order_by(FormatReport.created_at.desc())
        .limit(200)
    )
    return {
        "workers": workers,
        "format_reports": [
            {
                "id": str(r.id),
                "reference": reference,
                "worker_id": str(r.worker_id),
                "source_hash": r.source_hash,
                "result": r.result,
                "created_at": r.created_at,
            }
            for r, reference in reports
        ],
    }


class AgreementAcceptance(BaseModel):
    resource_id: uuid.UUID
    version: str
    accepted: bool


class WorkerQualification(BaseModel):
    verification_status: VerificationStatus
    clearance_level: ClearanceLevel
    jurisdictions: list[Literal["Texas"]] = Field(default_factory=list)
    transcript_types: list[TranscriptType] = Field(default_factory=list)
    review_notes: str = Field(min_length=5, max_length=2000)


@router.get("/admin/workers")
def worker_qualifications(admin: CurrentAdmin, db: DbSession):
    from app.models import User, WorkerProfile

    rows = db.execute(select(User, WorkerProfile).join(WorkerProfile, WorkerProfile.user_id == User.id))
    return [
        {
            "id": str(u.id),
            "name": u.full_name,
            "role": u.role.value,
            "verification_status": p.verification_status.value,
            "clearance_level": p.clearance_level.value,
            "jurisdictions": p.jurisdictions,
            "transcript_types": p.transcript_types,
            "nda_signed": p.nda_signed_at is not None,
            "onboarding_passed": p.onboarding_test_passed_at is not None,
        }
        for u, p in rows
        if u.role in {UserRole.TRANSCRIBER, UserRole.PROOFREADER, UserRole.CERTIFIER}
    ]


@router.put("/admin/workers/{worker_id}/qualification")
def qualify_worker(worker_id: uuid.UUID, body: WorkerQualification, admin: CurrentAdmin, db: DbSession):
    from app.models import WorkerProfile

    profile = db.get(WorkerProfile, worker_id)
    if profile is None:
        raise NotFound("Worker profile not found")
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
        .where(ResourceNote.category == "nda", ResourceNote.is_published == True)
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
        raise Conflict("Complete your worker profile first")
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


def require_client(user):
    if user.role != UserRole.CLIENT:
        raise Forbidden("Client access only")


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
    require_client(user)
    return [
        intake.order_out(db, o)
        for o in db.scalars(select(Order).where(Order.client_id == user.id).order_by(Order.created_at.desc()))
    ]


@router.post("/client/orders", status_code=201)
def new_order(body: IntakeIn, user: CurrentUser, db: DbSession):
    return intake.order_out(db, intake.create_order(db, user, body), include_intake=True)


@router.get("/client/orders/{order_id}")
def order_detail(order_id: uuid.UUID, user: CurrentUser, db: DbSession):
    order = intake.owned_order(db, user, order_id)
    result = intake.order_out(db, order, include_intake=True)
    versions = list(
        db.scalars(
            select(DeliveryVersion)
            .where(DeliveryVersion.order_id == order.id)
            .order_by(DeliveryVersion.version.desc())
        )
    )
    result["deliveries"] = [
        {
            "id": str(v.id),
            "version": v.version,
            "created_at": v.created_at,
            "redacted": v.redacted_pdf is not None,
        }
        for v in versions
    ]
    result["revisions"] = [
        {"id": str(r.id), "reason": r.reason, "status": r.status, "decision_notes": r.decision_notes}
        for r in db.scalars(select(RevisionRequest).where(RevisionRequest.order_id == order.id))
    ]
    return result


@router.post("/client/orders/{order_id}/uploads", status_code=201)
def start_upload(order_id: uuid.UUID, body: UploadIn, user: CurrentUser, db: DbSession):
    require_client(user)
    return uploads.initiate(db, user, intake.owned_order(db, user, order_id, lock=True), body)


@router.post("/client/orders/{order_id}/uploads/{media_id}/complete")
def finish_upload(order_id: uuid.UUID, media_id: uuid.UUID, user: CurrentUser, db: DbSession):
    require_client(user)
    return uploads.complete(db, user, intake.owned_order(db, user, order_id, lock=True), media_id)


@router.post("/client/orders/{order_id}/checkout")
def pay(order_id: uuid.UUID, user: CurrentUser, db: DbSession):
    require_client(user)
    return checkout(db, user, order_id)


@router.delete("/client/orders/{order_id}/uploads/{media_id}")
def discard_upload(order_id: uuid.UUID, media_id: uuid.UUID, user: CurrentUser, db: DbSession):
    require_client(user)
    return uploads.discard(db, user, intake.owned_order(db, user, order_id, lock=True), media_id)


@router.post("/payments/stripe/webhook")
async def webhook(request: Request, db: DbSession):
    settings = get_settings()
    if not settings.stripe_webhook_secret:
        raise Conflict("Stripe webhook is not configured")
    raw = await request.body()
    try:
        event = stripe.Webhook.construct_event(
            raw, request.headers.get("stripe-signature", ""), settings.stripe_webhook_secret
        )
    except (ValueError, stripe.SignatureVerificationError):
        raise DomainError("Invalid webhook signature", code="INVALID_SIGNATURE")
    apply_paid_session(db, event)
    return {"received": True}


@router.get("/client/orders/{order_id}/invoice")
def invoice(order_id: uuid.UUID, user: CurrentUser, db: DbSession):
    order = intake.owned_order(db, user, order_id)
    q = (
        db.get(Quote, order.accepted_quote_id)
        if order.accepted_quote_id
        else intake.latest_quote(db, order.id)
    )
    if q is None:
        raise NotFound("No quote has been issued")
    return {
        "reference": order.reference,
        "client": user.full_name,
        "quote": intake.quote_out(q),
        "receipt": q.payment_status == "paid",
    }


@router.get("/client/orders/{order_id}/deliveries/{version_id}/{format}")
def download(
    order_id: uuid.UUID,
    version_id: uuid.UUID,
    format: str,
    user: CurrentUser,
    db: DbSession,
    redacted: bool = False,
):
    order = intake.owned_order(db, user, order_id)
    version = db.get(DeliveryVersion, version_id)
    if not version or version.order_id != order.id or format not in {"pdf", "docx"}:
        raise NotFound("Delivery not found")
    data = getattr(version, ("redacted_" if redacted else "") + format)
    if data is None:
        raise NotFound("No approved redacted copy exists")
    audit.record(
        db,
        actor_id=user.id,
        action="delivery.downloaded",
        entity_type="delivery_version",
        entity_id=version.id,
        meta={"format": format, "redacted": redacted},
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
            "Content-Disposition": f'attachment; filename="{order.reference}-v{version.version}.{format}"',
            "Cache-Control": "private, no-store",
        },
    )


@router.post("/client/orders/{order_id}/revisions", status_code=201)
def request_revision(order_id: uuid.UUID, body: RevisionIn, user: CurrentUser, db: DbSession):
    require_client(user)
    order = intake.owned_order(db, user, order_id, lock=True)
    revision = delivery.request_revision(db, user, order, body.reason)
    return {"id": str(revision.id), "status": revision.status}


@router.get("/admin/orders")
def admin_orders(admin: CurrentAdmin, db: DbSession):
    return [
        intake.order_out(db, o, include_intake=True)
        for o in db.scalars(select(Order).order_by(Order.created_at.desc()))
    ]


@router.post("/admin/orders/{order_id}/quote")
def issue_quote(order_id: uuid.UUID, body: QuoteDecision, admin: CurrentAdmin, db: DbSession):
    return intake.quote_out(
        intake.issue_quote(db, admin, intake.owned_order(db, admin, order_id, lock=True), body)
    )


@router.post("/admin/orders/{order_id}/approve-intake")
def approve_intake(order_id: uuid.UUID, admin: CurrentAdmin, db: DbSession):
    order = intake.owned_order(db, admin, order_id, lock=True)
    intake.review_intake(db, admin, order)
    return intake.order_out(db, order)


@router.get("/admin/revisions")
def revision_queue(admin: CurrentAdmin, db: DbSession):
    return [
        {"id": str(r.id), "order_id": str(r.order_id), "reason": r.reason, "status": r.status}
        for r in db.scalars(select(RevisionRequest).order_by(RevisionRequest.created_at.desc()))
    ]


@router.post("/admin/revisions/{revision_id}/decide")
def revision_decide(revision_id: uuid.UUID, body: RevisionDecision, admin: CurrentAdmin, db: DbSession):
    r = delivery.decide_revision(db, admin, revision_id, body)
    return {"id": str(r.id), "status": r.status}


@router.get("/admin/audit")
def audit_log(admin: CurrentAdmin, db: DbSession, limit: int = 100):
    from app.models import AuditLog

    rows = db.scalars(select(AuditLog).order_by(AuditLog.created_at.desc()).limit(max(1, min(limit, 500))))
    return [
        {
            "id": str(r.id),
            "actor_id": str(r.actor_id) if r.actor_id else None,
            "action": r.action,
            "entity_id": str(r.entity_id),
            "created_at": r.created_at,
        }
        for r in rows
    ]


@router.get("/admin/payroll")
def payroll_records(admin: CurrentAdmin, db: DbSession):
    from app.models import PayrollRecord

    return [
        {
            "id": str(r.id),
            "order_id": str(r.order_id),
            "worker_id": str(r.worker_id),
            "role": r.role.value,
            "currency": r.currency,
            "amount": str(r.calculated_amount),
            "retained": str(r.retained_amount),
            "release_at": r.retention_release_at,
            "status": r.status.value,
        }
        for r in db.scalars(select(PayrollRecord).order_by(PayrollRecord.created_at.desc()))
    ]


@router.post("/admin/payroll/release-retention")
def release_retention(admin: CurrentAdmin, db: DbSession):
    from app.services.wallets import release_retention

    return release_retention(db, admin)
