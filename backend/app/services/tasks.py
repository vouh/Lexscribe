"""Admin task publishing and the worker claim approval workflow."""

import uuid
from datetime import UTC, datetime
from decimal import Decimal

from sqlalchemy import select
from sqlalchemy.orm import Session, joinedload

from app import audit
from app.core import orchestration
from app.core.errors import Conflict, DomainError, EligibilityError, NotFound
from app.models import Assignment, GlossaryTerm, Order, User
from app.models.enums import (
    WORKER_ROLES,
    AssignmentRole,
    AssignmentStatus,
    CaseType,
    DeliveryTier,
    OrderStatus,
    TranscriptType,
    UserStatus,
    VerbatimMode,
)
from app.repositories import assignments as assignments_repo
from app.repositories import transcripts as transcripts_repo
from app.services import eligibility


def list_orders(db: Session) -> list[Order]:
    return list(
        db.scalars(
            select(Order)
            .where(Order.status.in_((OrderStatus.ELIGIBILITY_CHECK, OrderStatus.ASSIGNED)))
            .order_by(Order.created_at.desc())
        ).all()
    )


def list_tasks(db: Session, *, claims_only: bool = False) -> list[Assignment]:
    stmt = select(Assignment).options(joinedload(Assignment.order), joinedload(Assignment.worker))
    if claims_only:
        stmt = stmt.where(Assignment.status == AssignmentStatus.WAITING_APPROVAL)
    return list(db.scalars(stmt.order_by(Assignment.created_at.desc())).unique().all())


def create_task(
    db: Session,
    *,
    admin: User,
    order_id: uuid.UUID,
    role: AssignmentRole,
    due_at: datetime,
    worker_id: uuid.UUID | None,
    estimated_pay: Decimal,
    pay_currency: str,
) -> Assignment:
    if role == AssignmentRole.CERTIFIER:
        raise DomainError("Certified records are not offered at launch; publish an unofficial/reference task instead", code="CERTIFICATION_NOT_IN_LAUNCH_SCOPE")
    order = db.scalar(select(Order).where(Order.id == order_id).with_for_update())
    if order is None:
        raise NotFound("Order not found")
    from app.services.intake import require_payment, require_recordings
    require_payment(db, order)
    require_recordings(db, order)
    if order.certification_required:
        raise DomainError("Certified records are not offered at launch; change the order to unofficial/reference delivery first", code="CERTIFICATION_NOT_IN_LAUNCH_SCOPE")
    existing_task = None
    from app.services.scoping import is_scoping
    scoping = is_scoping(db, order.id)
    if role == AssignmentRole.PROOFREADER:
        if order.status not in ({OrderStatus.ELIGIBILITY_CHECK, OrderStatus.ASSIGNED} if scoping else {OrderStatus.INDEPENDENT_QA}):
            raise Conflict("Proofreading can only be assigned after a transcript is submitted")
        if not scoping and assignments_repo.submitted_transcription(db, order.id) is None:
            raise Conflict("A submitted transcript is required before assigning proofreading")
        if scoping and order.status == OrderStatus.ELIGIBILITY_CHECK:
            orchestration.transition(order, OrderStatus.ASSIGNED)
        existing_task = db.scalar(
            select(Assignment).where(
                Assignment.order_id == order.id,
                Assignment.role == AssignmentRole.PROOFREADER,
                Assignment.status != AssignmentStatus.DECLINED,
            ).with_for_update()
        )
        if existing_task is not None and (existing_task.worker_id is not None or existing_task.status != AssignmentStatus.OFFERED):
            raise Conflict("This order already has an active proofreading assignment")
    elif scoping:
        raise Conflict("Publish a proofreading assignment for this order")
    elif order.status == OrderStatus.ELIGIBILITY_CHECK:
        orchestration.transition(order, OrderStatus.ASSIGNED)
    elif order.status == OrderStatus.ASSIGNED:
        pass
    else:
        raise Conflict("Only eligible orders can be published for this task role")
    if role == AssignmentRole.TRANSCRIBER:
        existing_task = db.scalar(select(Assignment).where(
            Assignment.order_id == order.id,
            Assignment.role == AssignmentRole.TRANSCRIBER,
            Assignment.status != AssignmentStatus.DECLINED,
        ).with_for_update())
        if existing_task is not None and (existing_task.worker_id is not None or existing_task.status != AssignmentStatus.OFFERED):
            raise Conflict("This order already has an active transcription assignment")
    if worker_id is not None:
        worker = db.get(User, worker_id)
        if worker is None or worker.role not in WORKER_ROLES or worker.status != UserStatus.ACTIVE:
            raise NotFound("Active worker not found")
        reasons = eligibility.check(db, worker=worker, profile=worker.worker_profile, order=order, role=role)
        if reasons:
            raise EligibilityError(reasons)
    task = existing_task or Assignment(
        order_id=order.id,
        worker_id=worker_id,
        role=role,
        status=AssignmentStatus.OFFERED,
        due_at=due_at,
        estimated_pay=estimated_pay,
        pay_currency=pay_currency.upper(),
    )
    if existing_task is not None:
        task.worker_id = worker_id
        task.due_at = due_at
        task.estimated_pay = estimated_pay
        task.pay_currency = pay_currency.upper()
    db.add(task)
    db.flush()
    audit.record(
        db,
        actor_id=admin.id,
        action="task.published",
        entity_type="assignment",
        entity_id=task.id,
        meta={"order_id": str(order.id), "worker_id": str(worker_id) if worker_id else None},
    )
    db.commit()
    return assignments_repo.get_task(db, task.id) or task


def get_worker_task(db: Session, worker: User, task_id: uuid.UUID) -> Assignment:
    task = assignments_repo.get_task(db, task_id)
    if task is None:
        raise NotFound("Task not found")
    # Super admins may open any task for oversight / local testing.
    if str(getattr(worker.role, "value", worker.role)) == "super_admin":
        return task
    if task.worker_id is not None and task.worker_id != worker.id:
        raise NotFound("Task not found")
    return task


def claim_task(db: Session, worker: User, task_id: uuid.UUID) -> Assignment:
    task = assignments_repo.get_task(db, task_id, lock=True)
    if task is None or task.worker_id is not None:
        raise NotFound("Open task not found")
    if task.status != AssignmentStatus.OFFERED:
        raise Conflict("This task is no longer open")
    reasons = eligibility.check(db, worker=worker, profile=worker.worker_profile, order=task.order, role=task.role)
    if reasons:
        raise EligibilityError(reasons)
    task.worker_id = worker.id
    task.status = AssignmentStatus.WAITING_APPROVAL
    audit.record(db, actor_id=worker.id, action="task.claim_requested", entity_type="assignment", entity_id=task.id)
    db.commit()
    return assignments_repo.get_task(db, task.id) or task


def approve_claim(db: Session, admin: User, task_id: uuid.UUID) -> Assignment:
    """Approve a claim request. Worker stays assigned and must Start task next (accept)."""
    task = assignments_repo.get_task(db, task_id, lock=True)
    if task is None or task.status != AssignmentStatus.WAITING_APPROVAL or task.worker_id is None:
        raise Conflict("This task has no pending claim")
    # Back to offered with worker_id set — not claimable; UI shows Start task until accept().
    task.status = AssignmentStatus.OFFERED
    task.accepted_at = None
    audit.record(db, actor_id=admin.id, action="task.claim_approved", entity_type="assignment", entity_id=task.id)
    db.commit()
    return assignments_repo.get_task(db, task.id) or task


def reject_claim(db: Session, admin: User, task_id: uuid.UUID) -> Assignment:
    task = assignments_repo.get_task(db, task_id, lock=True)
    if task is None or task.status != AssignmentStatus.WAITING_APPROVAL or task.worker_id is None:
        raise Conflict("This task has no pending claim")
    claimant = task.worker_id
    task.worker_id = None
    task.status = AssignmentStatus.OFFERED
    task.accepted_at = None
    audit.record(db, actor_id=admin.id, action="task.claim_rejected", entity_type="assignment", entity_id=task.id,
                 meta={"worker_id": str(claimant)})
    db.commit()
    return assignments_repo.get_task(db, task.id) or task


def finalize_proofreading(db: Session, admin: User, task_id: uuid.UUID, *, approve: bool) -> Assignment:
    task = assignments_repo.get_task(db, task_id, lock=True)
    if task is None or task.role != AssignmentRole.PROOFREADER or task.status != AssignmentStatus.SUBMITTED_QA:
        raise Conflict("This proofreading task is not waiting for admin approval")
    transcription = assignments_repo.submitted_transcription(db, task.order_id)
    from app.services.scoping import is_scoping
    if transcription is None and not is_scoping(db, task.order_id):
        raise Conflict("The submitted transcription could not be found")

    now = datetime.now(UTC)
    if approve:
        from app.services.delivery import freeze
        freeze(db, admin, task.order)
        from app.rules.templates import resolve_template
        template = resolve_template(task.order, strict=True)
        if template["initials_required"] and task.order.protected_identities is None:
            raise DomainError("Record the approved protected-name mapping before release", code="IDENTITY_REVIEW_REQUIRED")
        if task.order.redacted_copy_required:
            from app.services.redaction_workflow import _latest, current_hash
            from app.models.enums import RedactionStatus
            request = _latest(db, task.order_id)
            if not request or request.status != RedactionStatus.GENERATED or request.source_hash != current_hash(db, task.order):
                raise DomainError("A current approved redacted copy is required before release", code="REDACTION_REVIEW_REQUIRED")
        orchestration.transition(task.order, OrderStatus.APPROVED_FOR_DELIVERY)
        orchestration.transition(task.order, OrderStatus.DELIVERED)
        task.status = AssignmentStatus.COMPLETED
        task.completed_at = now
        if transcription:
            transcription.status = AssignmentStatus.COMPLETED
            transcription.completed_at = now
        action = "proofreading.approved_for_delivery"
    else:
        # Keep the approved transcript on hold and reopen the proofreader assignment.
        task.status = AssignmentStatus.RETURNED
        action = "proofreading.returned_for_rework"

    audit.record(db, actor_id=admin.id, action=action, entity_type="assignment", entity_id=task.id)
    db.commit()
    return assignments_repo.get_task(db, task.id) or task


def update_order_details(
    db: Session,
    *,
    admin: User,
    order_id: uuid.UUID,
    matter_name: str | None = None,
    transcript_type: TranscriptType | None = None,
    case_type: CaseType | None = None,
    delivery_tier: DeliveryTier | None = None,
    verbatim_mode: VerbatimMode | None = None,
    timestamps_required: bool | None = None,
    certification_required: bool | None = None,
    redacted_copy_required: bool | None = None,
    ai_authorized: bool | None = None,
    external_ai_authorized: bool | None = None,
    max_ai_runs: int | None = None,
    proceeding_type: str | None = None,
    timestamp_mode: str | None = None,
    timestamp_interval_seconds: int | None = None,
    protected_identities: dict[str, str] | None = None,
    protect_identities: bool | None = None,
    template_options: dict | None = None,
    redaction_categories: list[str] | None = None,
    redaction_policy_approved: bool | None = None,
) -> Order:
    """Admin edits the task/order fields workers see on Learn more."""
    order = db.get(Order, order_id)
    if order is None:
        raise NotFound("Order not found")
    if certification_required:
        raise DomainError("Certified records are not offered at launch", code="CERTIFICATION_NOT_IN_LAUNCH_SCOPE")
    if matter_name is not None:
        order.matter_name = matter_name.strip() or None
    if transcript_type is not None:
        order.transcript_type = transcript_type
    if case_type is not None:
        if order.case_type != case_type:
            order.redaction_policy_approved = False
        order.case_type = case_type
    if delivery_tier is not None:
        order.delivery_tier = delivery_tier
    if verbatim_mode is not None:
        order.verbatim_mode = verbatim_mode
    if timestamps_required is not None:
        order.timestamps_required = timestamps_required
    if certification_required is not None:
        order.certification_required = False
    if redacted_copy_required is not None:
        order.redacted_copy_required = redacted_copy_required
    ai_before = (order.ai_authorized, order.external_ai_authorized)
    if ai_authorized is not None:
        order.ai_authorized = ai_authorized
        if not ai_authorized:
            order.external_ai_authorized = False
    if external_ai_authorized is not None:
        order.external_ai_authorized = bool(external_ai_authorized and order.ai_authorized)
    if max_ai_runs is not None:
        order.max_ai_runs = max(1, min(50, int(max_ai_runs)))
    if proceeding_type is not None:
        order.proceeding_type = proceeding_type
    if timestamp_mode is not None:
        order.timestamp_mode = timestamp_mode
        order.timestamps_required = timestamp_mode != "off"
    elif timestamps_required is not None:
        order.timestamp_mode = "speaker_change" if timestamps_required else "off"
    if timestamp_interval_seconds is not None:
        order.timestamp_interval_seconds = timestamp_interval_seconds
    if protected_identities is not None:
        if any(not name.strip() or not initials.strip() for name, initials in protected_identities.items()):
            raise DomainError("Protected names and initials must be nonempty", code="INVALID_IDENTITIES")
        order.protected_identities = protected_identities
    if protect_identities is not None:
        order.protect_identities = protect_identities
    if template_options is not None:
        from app.rules.templates import validate_options
        validate_options(template_options)
        order.template_options = template_options
    if redaction_categories is not None:
        from app.models.enums import SensitiveTagType
        if set(redaction_categories) - {t.value for t in SensitiveTagType}:
            raise DomainError("Unknown redaction category", code="INVALID_REDACTION_POLICY")
        order.redaction_categories = sorted(set(redaction_categories))
        order.redaction_policy_approved = False
    if redaction_policy_approved is not None:
        if redaction_policy_approved and order.redaction_categories is None:
            raise DomainError("Select the client-approved redaction categories first", code="INVALID_REDACTION_POLICY")
        order.redaction_policy_approved = redaction_policy_approved
    from app.rules.templates import resolve_template
    resolve_template(order, strict=True)
    audit.record(
        db,
        actor_id=admin.id,
        action="order.task_details_updated",
        entity_type="order",
        entity_id=order.id,
        meta={"ai_authorized": order.ai_authorized, "external_ai_authorized": order.external_ai_authorized}
        if ai_before != (order.ai_authorized, order.external_ai_authorized)
        else None,
    )
    db.commit()
    db.refresh(order)
    return order


def list_glossary(db: Session, order_id: uuid.UUID) -> list[GlossaryTerm]:
    if db.get(Order, order_id) is None:
        raise NotFound("Order not found")
    return transcripts_repo.glossary_for_order(db, order_id)


def add_glossary_term(
    db: Session,
    *,
    admin: User,
    order_id: uuid.UUID,
    term: str,
    expansion: str | None,
    category: str | None,
) -> GlossaryTerm:
    if db.get(Order, order_id) is None:
        raise NotFound("Order not found")
    cleaned = term.strip()
    if not cleaned:
        raise Conflict("Term is required")
    row = GlossaryTerm(
        order_id=order_id,
        term=cleaned,
        expansion=(expansion or "").strip() or None,
        category=(category or "").strip() or None,
    )
    db.add(row)
    audit.record(
        db,
        actor_id=admin.id,
        action="glossary.term_added",
        entity_type="order",
        entity_id=order_id,
        meta={"term": cleaned},
    )
    db.commit()
    db.refresh(row)
    return row


def delete_glossary_term(db: Session, *, admin: User, order_id: uuid.UUID, term_id: uuid.UUID) -> None:
    row = db.get(GlossaryTerm, term_id)
    if row is None or row.order_id != order_id:
        raise NotFound("Glossary term not found")
    db.delete(row)
    audit.record(
        db,
        actor_id=admin.id,
        action="glossary.term_deleted",
        entity_type="order",
        entity_id=order_id,
        meta={"term_id": str(term_id)},
    )
    db.commit()
