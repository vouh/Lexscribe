"""Create complete tasks directly from the administrator's Add task dialog."""

import uuid
from datetime import UTC, datetime
from decimal import Decimal
from typing import Literal

from fastapi import APIRouter
from pydantic import BaseModel, ConfigDict, Field, model_validator
from sqlalchemy import delete, select

from app import audit
from app.core import orchestration
from app.core.errors import Conflict, DomainError, NotFound
from app.models import Assignment, GlossaryTerm, MediaFile, Order, TranscriptSegment, User
from app.models.enums import (
    AssignmentRole,
    CaseType,
    ClearanceLevel,
    DeliveryTier,
    OrderStatus,
    SensitiveTagType,
    TranscriptType,
    UserRole,
    UserStatus,
    VerbatimMode,
)
from app.models.production import OrderIntake
from app.rules import format_profile
from app.rules.templates import resolve_template, validate_options
from app.schemas.production import UploadIn
from app.security.rbac import CurrentAdmin, DbSession, require_permission
from app.services import eligibility, intake, tasks, uploads

router = APIRouter(prefix="/admin/task-drafts", tags=["admin"])


class GlossaryIn(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)
    term: str = Field(min_length=1, max_length=200)
    expansion: str | None = Field(default=None, max_length=2000)
    category: str | None = Field(default=None, max_length=40)


class DraftIn(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)

    name: str = Field(min_length=1, max_length=300)
    client_id: uuid.UUID | None = None
    company_owned: bool = False
    role: Literal["transcriber", "proofreader"] = "transcriber"
    transcript_type: TranscriptType = TranscriptType.TEXAS_UFM
    case_type: CaseType = CaseType.CIVIL
    proceeding_type: Literal["hearing", "trial", "motion", "deposition", "euo", "sworn_statement", "non_court"] = "hearing"
    delivery_tier: DeliveryTier = DeliveryTier.STANDARD
    verbatim_mode: VerbatimMode = VerbatimMode.TRUE
    timestamp_mode: Literal["off", "periodic", "speaker_change"] = "speaker_change"
    timestamp_interval_seconds: int = Field(default=60, ge=1, le=3600)
    certification_required: bool = False
    redacted_copy_required: bool = False
    redaction_categories: list[str] | None = None
    redaction_policy_approved: bool = False
    ai_authorized: bool = False
    external_ai_authorized: bool = False
    max_ai_runs: int = Field(default=3, ge=1, le=50)
    contains_sensitive: bool = False
    required_clearance: ClearanceLevel = ClearanceLevel.CONFIDENTIAL
    protect_identities: bool = False
    protected_identities: dict[str, str] | None = None
    template_options: dict = Field(default_factory=dict)
    glossary: list[GlossaryIn] = Field(default_factory=list, max_length=500)

    @model_validator(mode="after")
    def validate_details(self):
        if self.company_owned == (self.client_id is not None):
            raise ValueError("Choose either LexScribe or a client")
        if self.certification_required and self.transcript_type == TranscriptType.PLAIN_VERBATIM:
            raise ValueError("Plain verbatim cannot be certified")
        if self.external_ai_authorized and not self.ai_authorized:
            raise ValueError("External AI requires permission to use AI drafts")
        terms = [g.term for g in self.glossary]
        if len(terms) != len(set(terms)):
            raise ValueError("Each glossary term must be unique")
        if self.protected_identities is not None and any(
            not k.strip() or not v.strip() for k, v in self.protected_identities.items()
        ):
            raise ValueError("Protected names and initials must be nonempty")
        if self.redaction_categories is not None and set(self.redaction_categories) - {t.value for t in SensitiveTagType}:
            raise ValueError("Unknown redaction category")
        return self


class PublishIn(BaseModel):
    override_reason: str | None = Field(default=None, max_length=2000)
    due_at: datetime
    worker_id: uuid.UUID | None = None
    estimated_pay: Decimal = Field(ge=0, max_digits=12, decimal_places=2)
    pay_currency: str = Field(default="USD", pattern=r"^[A-Za-z]{3}$")


def _draft(db, order_id, *, allow_published=False):
    order = db.scalar(select(Order).where(Order.id == order_id).with_for_update())
    record = db.scalar(select(OrderIntake).where(OrderIntake.order_id == order_id))
    if order is None or record is None or record.details.get("created_by_admin") is not True:
        raise NotFound("Task draft not found")
    if not allow_published and order.status != OrderStatus.ORDER_RECEIVED:
        raise Conflict("This task has already been published")
    return order, record


def _apply(db, order, record, body: DraftIn, admin):
    client = admin if body.company_owned else db.get(User, body.client_id)
    if not body.company_owned and (client is None or client.role != UserRole.CLIENT or client.status != UserStatus.ACTIVE):
        raise DomainError("Choose an active client")
    validate_options(body.template_options)
    protected = body.protect_identities or body.case_type in {
        CaseType.JUVENILE, CaseType.PARENTAL_RIGHTS, CaseType.TERMINATION
    }
    if protected and body.protected_identities is None:
        raise DomainError("Confirm the protected names and initials before publishing")
    clearance = body.required_clearance
    if body.case_type in {CaseType.JUVENILE, CaseType.PARENTAL_RIGHTS, CaseType.TERMINATION}:
        clearance = ClearanceLevel.RESTRICTED
    elif body.contains_sensitive and clearance == ClearanceLevel.STANDARD:
        clearance = ClearanceLevel.CONFIDENTIAL

    order.client_id = client.id
    order.matter_name = body.name
    for key in (
        "transcript_type", "case_type", "proceeding_type", "delivery_tier", "verbatim_mode",
        "timestamp_mode", "timestamp_interval_seconds", "redacted_copy_required",
        "redaction_categories", "redaction_policy_approved", "ai_authorized",
        "external_ai_authorized", "max_ai_runs", "template_options",
    ):
        setattr(order, key, getattr(body, key))
    order.timestamps_required = body.timestamp_mode != "off"
    order.certification_required = body.certification_required
    order.required_clearance = clearance
    order.protect_identities = body.protect_identities
    order.protected_identities = body.protected_identities if protected else None
    order.template_version = 1
    resolve_template(order, strict=True)
    db.add(order)
    db.flush()
    record.order_id = order.id
    record.details = {
        "created_by_admin": True,
        "company_owned": body.company_owned,
        "created_by": str(admin.id),
        "service": "proofreading" if body.role == "proofreader" else "transcription",
        "matter_name": body.name,
        "contains_sensitive": body.contains_sensitive,
        "delivery_formats": ["pdf", "docx"],
        "reference_notes": "",
    }
    db.add(record)
    db.execute(delete(GlossaryTerm).where(GlossaryTerm.order_id == order.id))
    for g in body.glossary:
        db.add(GlossaryTerm(order_id=order.id, term=g.term, expansion=g.expansion or None, category=g.category))


@router.get("/options", dependencies=[require_permission("tasks.edit")])
def options(_: CurrentAdmin, db: DbSession):
    clients = db.scalars(
        select(User).where(User.role == UserRole.CLIENT, User.status == UserStatus.ACTIVE).order_by(User.full_name)
    )
    profiles = {
        f"{kind.value}:{mode.value}": format_profile(kind, verbatim_mode=mode.value)
        for kind in TranscriptType
        for mode in VerbatimMode
        if kind == TranscriptType.PLAIN_VERBATIM or mode == VerbatimMode.TRUE
    }
    return {
        "clients": [{"id": str(c.id), "full_name": c.full_name, "email": c.email} for c in clients],
        "format_profiles": {
            key: {k: p[k] for k in ("label", "verbatim_mode", "lines_per_page", "guidance")}
            for key, p in profiles.items()
        },
    }


@router.post("", status_code=201, dependencies=[require_permission("tasks.edit")])
def create_draft(body: DraftIn, admin: CurrentAdmin, db: DbSession):
    order = Order(
        id=uuid.uuid4(),
        reference=f"LS-{datetime.now(UTC).year}-{uuid.uuid4().hex[:10].upper()}",
        status=OrderStatus.ORDER_RECEIVED,
        # The administrator authorizes direct tasks; existing client orders retain their payment checks.
        commercial_gate_required=False,
        consent_version="admin-task-v1",
    )
    _apply(db, order, OrderIntake(), body, admin)
    audit.record(db, actor_id=admin.id, action="order.admin_task_created", entity_type="order", entity_id=order.id,
                 meta={"client_id": None if body.company_owned else str(order.client_id), "company_owned": body.company_owned})
    db.commit()
    return {"id": str(order.id)}


@router.put("/{order_id}", dependencies=[require_permission("tasks.edit")])
def update_draft(order_id: uuid.UUID, body: DraftIn, admin: CurrentAdmin, db: DbSession):
    order, record = _draft(db, order_id)
    _apply(db, order, record, body, admin)
    db.commit()
    return {"id": str(order.id)}


@router.post("/{order_id}/uploads", status_code=201, dependencies=[require_permission("tasks.edit")])
def start_upload(order_id: uuid.UUID, body: UploadIn, admin: CurrentAdmin, db: DbSession):
    order, _ = _draft(db, order_id)
    return uploads.initiate(db, admin, order, body)


@router.post("/{order_id}/uploads/{media_id}/complete", dependencies=[require_permission("tasks.edit")])
def complete_upload(order_id: uuid.UUID, media_id: uuid.UUID, admin: CurrentAdmin, db: DbSession):
    order, _ = _draft(db, order_id)
    return uploads.complete(db, admin, order, media_id)


@router.delete("/{order_id}/uploads/{media_id}", dependencies=[require_permission("tasks.edit")])
def remove_upload(order_id: uuid.UUID, media_id: uuid.UUID, admin: CurrentAdmin, db: DbSession):
    order, _ = _draft(db, order_id)
    return uploads.discard(db, admin, order, media_id)


@router.delete("/{order_id}", dependencies=[require_permission("tasks.edit")])
def discard_draft(order_id: uuid.UUID, admin: CurrentAdmin, db: DbSession):
    order, _ = _draft(db, order_id)
    if db.scalar(select(Assignment.id).where(Assignment.order_id == order.id).limit(1)):
        raise Conflict("This task has already been published")
    for model in (MediaFile, GlossaryTerm, TranscriptSegment, OrderIntake):
        db.execute(delete(model).where(model.order_id == order.id))
    audit.record(db, actor_id=admin.id, action="order.admin_task_discarded", entity_type="order", entity_id=order.id)
    db.delete(order)
    db.commit()
    return {"discarded": True}


@router.post("/{order_id}/publish", status_code=201, dependencies=[require_permission("tasks.edit")])
def publish(order_id: uuid.UUID, body: PublishIn, admin: CurrentAdmin, db: DbSession):
    from app.api.v1.admin import _task_out

    order, record = _draft(db, order_id, allow_published=True)
    existing = db.scalar(select(Assignment).where(Assignment.order_id == order.id))
    if existing is not None:
        return _task_out(existing)
    if order.status != OrderStatus.ORDER_RECEIVED:
        raise Conflict("This task draft cannot be published")

    due = body.due_at if body.due_at.tzinfo else body.due_at.replace(tzinfo=UTC)
    if due <= datetime.now(UTC):
        raise DomainError("Choose a due date and time in the future")
    intake.require_recordings(db, order)
    template = resolve_template(order, strict=True)
    if template["initials_required"] and order.protected_identities is None:
        raise Conflict("Confirm protected names and approved initials before publishing")
    role = AssignmentRole.PROOFREADER if record.details.get("service") == "proofreading" else AssignmentRole.TRANSCRIBER
    if body.worker_id is not None:
        worker = db.get(User, body.worker_id)
        if not tasks._receives_work(worker):
            raise NotFound("Active expert not found")
        reasons = eligibility.check(db, worker=worker, profile=worker.worker_profile, order=order, role=role, readiness=False)
        if reasons:
            from app.core.errors import EligibilityError
            raise EligibilityError(reasons)
    if role == AssignmentRole.PROOFREADER:
        from app.services.scoping import import_source
        import_source(db, order)

    orchestration.transition(order, OrderStatus.INTAKE_REVIEW)
    orchestration.transition(order, OrderStatus.ELIGIBILITY_CHECK)
    try:
        task = tasks.create_task(
            db, admin=admin, order_id=order.id, role=role, due_at=due, worker_id=body.worker_id,
            estimated_pay=body.estimated_pay, pay_currency=body.pay_currency, override_reason=body.override_reason,
        )
    except Exception:
        db.rollback()
        raise
    return _task_out(task)


@router.get("/{order_id}/uploads/{media_id}/parts/{number}", dependencies=[require_permission("tasks.edit")])
def upload_part(order_id: uuid.UUID, media_id: uuid.UUID, number: int, admin: CurrentAdmin, db: DbSession):
    from app.services import multipart
    order, _ = _draft(db,order_id)
    return multipart.part(db,order,media_id,number)
