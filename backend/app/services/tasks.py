"""Admin task publishing and the worker claim approval workflow."""

import uuid
from datetime import UTC, datetime
from decimal import Decimal

from sqlalchemy import delete, select
from sqlalchemy.orm import Session, joinedload

from app import audit
from app.core import orchestration
from app.core.errors import Conflict, DomainError, EligibilityError, NotFound
from app.models import Assignment, GlossaryTerm, Order, PayrollRecord, QaReview, TaskClaim, User
from app.models.enums import (
    ADMIN_ROLES,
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
from app.models.production import DeliveryVersion
from app.repositories import assignments as assignments_repo
from app.repositories import transcripts as transcripts_repo
from app.services import eligibility, routing

PUBLISHABLE = (
    AssignmentStatus.OFFERED,
    AssignmentStatus.WAITING_APPROVAL,
    AssignmentStatus.IN_PROGRESS,
    AssignmentStatus.RETURNED,
)

MOVABLE = (AssignmentStatus.OFFERED, AssignmentStatus.WAITING_APPROVAL, AssignmentStatus.IN_PROGRESS)


def _receives_work(user):
    return user is not None and user.status == UserStatus.ACTIVE and user.mfa_enabled and (
        user.role in WORKER_ROLES or (user.role in ADMIN_ROLES and user.worker_profile is not None)
    )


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
    override_reason: str | None = None,
) -> Assignment:
    order = db.scalar(select(Order).where(Order.id == order_id).with_for_update())
    if order is None:
        raise NotFound("Order not found")
    from app.services.intake import require_payment, require_recordings
    require_payment(db, order)
    require_recordings(db, order)
    if role == AssignmentRole.CERTIFIER:
        from app.services.certification import qa_passed
        qa_passed(db, order)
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
        if not _receives_work(worker):
            raise NotFound("Active expert not found")
        reasons = eligibility.check(db, worker=worker, profile=worker.worker_profile, order=order, role=role, readiness=False)
        if reasons:
            raise EligibilityError(reasons)
    if worker_id is not None:
        from app.services.routing import require_reason
        require_reason(db, admin, worker, order, override_reason)
    task = existing_task or Assignment(
        order_id=order.id,
        worker_id=worker_id,
        role=role,
        status=AssignmentStatus.OFFERED,
        due_at=due_at,
        estimated_pay=estimated_pay,
        pay_currency=pay_currency.upper(),
        published=True,
    )
    if existing_task is not None:
        task.worker_id = worker_id
        task.due_at = due_at
        task.estimated_pay = estimated_pay
        task.pay_currency = pay_currency.upper()
        task.published = True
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


def set_published(db: Session, admin: User, task_id: uuid.UUID, published: bool) -> Assignment:
    """Show a task to workers or take it off their lists. Nothing the worker saved is lost."""
    task = assignments_repo.get_task(db, task_id, lock=True)
    if task is None:
        raise NotFound("Task not found")
    if task.status not in PUBLISHABLE:
        raise Conflict("This task is already submitted or closed, so it can't be published or unpublished")
    if task.published != published:
        task.published = published
        action = "task.republished" if published else "task.unpublished"
        audit.record(db, actor_id=admin.id, action=action, entity_type="assignment", entity_id=task.id)
        db.commit()
    return assignments_repo.get_task(db, task.id) or task


_PAY_RECORDED = "The expert's pay for this task is already recorded, so it can't be changed here"


def _pay_recorded(db: Session, task: Assignment) -> bool:
    return task.status == AssignmentStatus.COMPLETED or (
        task.worker_id is not None
        and db.scalar(
            select(PayrollRecord.id).where(
                PayrollRecord.order_id == task.order_id,
                PayrollRecord.worker_id == task.worker_id,
                PayrollRecord.role == task.role,
            )
        )
        is not None
    )


def edit_task(
    db: Session,
    admin: User,
    task_id: uuid.UUID,
    *,
    due_at: datetime | None = None,
    estimated_pay: Decimal | None = None,
    pay_currency: str | None = None,
    order: dict | None = None,
) -> Assignment:
    """Change the deadline, the worker's pay or the order details. The client's price is the invoice, never this."""
    task = assignments_repo.get_task(db, task_id, lock=True)
    if task is None:
        raise NotFound("Task not found")
    changed, notice = {}, []
    if due_at is not None:
        due_at = due_at if due_at.tzinfo else due_at.replace(tzinfo=UTC)
        old = task.due_at if task.due_at.tzinfo else task.due_at.replace(tzinfo=UTC)
        if due_at != old:
            if due_at <= datetime.now(UTC):
                raise DomainError("Choose a due date and time in the future")
            task.due_at = due_at
            changed["due_at"] = due_at.isoformat()
            notice.append("The deadline changed.")
    pay = Decimal(str(task.estimated_pay)) if estimated_pay is None else estimated_pay
    currency = (pay_currency or task.pay_currency).upper()
    if (pay, currency) != (Decimal(str(task.estimated_pay)), task.pay_currency):
        if _pay_recorded(db, task):
            raise Conflict(_PAY_RECORDED, code="PAY_RECORDED")
        changed["pay"] = {"from": f"{task.estimated_pay} {task.pay_currency}", "to": f"{pay} {currency}"}
        task.estimated_pay, task.pay_currency = pay, currency
        notice.append(f"Your pay is now {pay:.2f} {currency}.")
    if changed:
        audit.record(db, actor_id=admin.id, action="task.updated", entity_type="assignment", entity_id=task.id,
                     meta={**changed, "notice": " ".join(notice)})
    if order:
        update_order_details(db, admin=admin, order_id=task.order_id, **order)
    db.commit()
    return assignments_repo.get_task(db, task.id) or task


_BEING_REVIEWED = {
    OrderStatus.VERIFICATION, OrderStatus.INDEPENDENT_QA, OrderStatus.REWORK_REQUIRED, OrderStatus.APPROVED_FOR_DELIVERY,
}


def delete_blocker(db: Session, task: Assignment) -> str | None:
    """Why this task must stay, or None. Finished work is the record behind QA scores and pay."""
    if task.status in (AssignmentStatus.SUBMITTED_QA, AssignmentStatus.COMPLETED):
        return "The work was already submitted"
    if _pay_recorded(db, task) or db.scalar(select(QaReview.id).where(QaReview.assignment_id == task.id).limit(1)):
        return "It has a review or pay record"
    if task.status != AssignmentStatus.DECLINED and task.order.status in _BEING_REVIEWED:
        return "The order is waiting on this step. Assign it to someone else instead"
    return None


def delete_tasks(db: Session, admin: User, ids: list[uuid.UUID]) -> dict:
    """Delete tasks that have no finished work. All of them go or none do. The order and its transcript stay."""
    wanted = set(ids)
    rows = db.scalars(select(Assignment).where(Assignment.id.in_(wanted)).order_by(Assignment.id).with_for_update()).all()
    if len(rows) != len(wanted):
        raise NotFound("A selected task no longer exists. Refresh and try again")
    kept = [f"{task.order.reference}: {reason}." for task in rows if (reason := delete_blocker(db, task))]
    if kept:
        raise Conflict("Nothing was deleted. " + " ".join(kept), code="TASK_HAS_WORK")
    for task in rows:
        worker_id, task.worker_id = task.worker_id, None  # so the worker's notice does not link to it
        for claim in assignments_repo.claims(db, task.id):
            audit.record(db, actor_id=admin.id, action="task.claim_rejected", entity_type="assignment", entity_id=task.id,
                         meta={"worker_id": str(claim.worker_id)})
        audit.record(db, actor_id=admin.id, action="task.deleted", entity_type="assignment", entity_id=task.id,
                     meta={"reference": task.order.reference, "task_name": task.order.matter_name, "role": task.role.value, "status": task.status.value,
                           "pay": f"{task.estimated_pay} {task.pay_currency}",
                           "worker_id": str(worker_id) if worker_id and task.status != AssignmentStatus.DECLINED else None})
        order = task.order
        db.execute(delete(TaskClaim).where(TaskClaim.assignment_id == task.id))
        db.delete(task)
        db.flush()
        left = db.scalar(select(Assignment.id).where(
            Assignment.order_id == order.id, Assignment.status != AssignmentStatus.DECLINED).limit(1))
        delivered = db.scalar(select(DeliveryVersion.id).where(DeliveryVersion.order_id == order.id).limit(1))
        # Ready to be given out again, unless the client already has a finished version.
        if left is None and delivered is None and order.status in (OrderStatus.ASSIGNED, OrderStatus.DRAFT_IN_PROGRESS):
            orchestration.transition(order, OrderStatus.ELIGIBILITY_CHECK)
    db.commit()
    return {"deleted": len(rows)}


def get_worker_task(db: Session, worker: User, task_id: uuid.UUID) -> Assignment:
    task = assignments_repo.get_task(db, task_id)
    if task is None:
        raise NotFound("Task not found")
    # Super admins may open any task for oversight / local testing.
    if str(getattr(worker.role, "value", worker.role)) == "super_admin":
        return task
    if not task.published or (task.worker_id is not None and task.worker_id != worker.id):
        raise NotFound("Task not found")
    return task


def claim_task(db: Session, worker: User, task_id: uuid.UUID) -> Assignment:
    """Ask for an open task. Any number of workers may ask; the admin accepts one."""
    task = assignments_repo.get_task(db, task_id, lock=True)
    if task is None or task.worker_id is not None or not task.published:
        raise NotFound("Open task not found")
    if task.status not in (AssignmentStatus.OFFERED, AssignmentStatus.WAITING_APPROVAL):
        raise Conflict("This task is no longer open")
    claim = assignments_repo.claim_by(db, task.id, worker.id)
    if claim and claim.status == "pending":
        raise Conflict("You already claimed this task. An admin will review it.")
    reasons = eligibility.check(db, worker=worker, profile=worker.worker_profile, order=task.order, role=task.role)
    if reasons:
        raise EligibilityError(reasons)
    if claim is None:
        claim = TaskClaim(assignment_id=task.id, worker_id=worker.id)
        db.add(claim)
    claim.status, claim.claimed_at = "pending", datetime.now(UTC)
    task.status = AssignmentStatus.WAITING_APPROVAL
    audit.record(db, actor_id=worker.id, action="task.claim_requested", entity_type="assignment", entity_id=task.id)
    db.commit()
    return assignments_repo.get_task(db, task.id) or task


def _movable(db: Session, task_id: uuid.UUID) -> Assignment:
    task = assignments_repo.get_task(db, task_id, lock=True)
    if task is None:
        raise NotFound("Task not found")
    if task.status not in MOVABLE:
        raise Conflict("This task was already submitted, returned for changes or closed, so it stays with its expert")
    return task


def _take_back(db: Session, admin: User, task: Assignment) -> None:
    """Remove the current worker. The transcript belongs to the order, so nothing saved is lost."""
    previous = task.worker_id
    if previous is None:
        return
    if task.status == AssignmentStatus.IN_PROGRESS:
        # Remembered so they cannot later proofread work they started.
        claim = assignments_repo.claim_by(db, task.id, previous)
        if claim is None:
            claim = TaskClaim(assignment_id=task.id, worker_id=previous, claimed_at=datetime.now(UTC))
            db.add(claim)
        claim.status = "withdrawn"
    task.worker_id = None
    task.accepted_at = None
    task.status = AssignmentStatus.OFFERED
    audit.record(db, actor_id=admin.id, action="task.withdrawn", entity_type="assignment", entity_id=task.id,
                 meta={"worker_id": str(previous)})


def _give(db: Session, admin: User, task: Assignment, worker_id: uuid.UUID, action: str) -> Assignment:
    """Hand the task to one worker, who must press Start next. Everyone else who claimed it is turned down."""
    task.worker_id = worker_id
    task.published = True  # they are told to start, so they must be able to see it
    task.status = AssignmentStatus.OFFERED
    task.accepted_at = None
    for claim in assignments_repo.claims(db, task.id):
        claim.status = "approved" if claim.worker_id == worker_id else "rejected"
        if claim.status == "rejected":
            audit.record(db, actor_id=admin.id, action="task.claim_rejected", entity_type="assignment",
                         entity_id=task.id, meta={"worker_id": str(claim.worker_id)})
    audit.record(db, actor_id=admin.id, action=action, entity_type="assignment", entity_id=task.id,
                 meta={"worker_id": str(worker_id)})
    db.commit()
    return assignments_repo.get_task(db, task.id) or task


def assign_task(db: Session, admin: User, task_id: uuid.UUID, worker_id: uuid.UUID, override_reason: str | None = None) -> Assignment:
    task = _movable(db, task_id)
    if task.worker_id == worker_id:
        raise Conflict("This expert already has the task")
    worker = db.get(User, worker_id)
    if not _receives_work(worker):
        raise NotFound("Active expert not found")
    reasons = eligibility.check(db, worker=worker, profile=worker.worker_profile, order=task.order, role=task.role, readiness=False)
    if reasons:
        raise EligibilityError(reasons)
    from app.services.routing import require_reason
    require_reason(db, admin, worker, task.order, override_reason)
    _take_back(db, admin, task)
    return _give(db, admin, task, worker_id, "task.assigned")


def open_task(db: Session, admin: User, task_id: uuid.UUID) -> Assignment:
    """Put the task on every worker's list for anyone eligible to claim."""
    task = _movable(db, task_id)
    if task.worker_id is None and task.published:
        raise Conflict("This task is already open to all experts")
    _take_back(db, admin, task)
    task.published = True
    audit.record(db, actor_id=admin.id, action="task.opened", entity_type="assignment", entity_id=task.id)
    db.commit()
    return assignments_repo.get_task(db, task.id) or task


def _pending_claim(db: Session, task_id: uuid.UUID, worker_id: uuid.UUID) -> tuple[Assignment, TaskClaim]:
    task = assignments_repo.get_task(db, task_id, lock=True)
    claim = assignments_repo.claim_by(db, task_id, worker_id)
    if task is None or task.worker_id is not None or claim is None or claim.status != "pending":
        raise Conflict("This claim was already answered")
    return task, claim


def approve_claim(db: Session, admin: User, task_id: uuid.UUID, worker_id: uuid.UUID) -> Assignment:
    task, claim = _pending_claim(db, task_id, worker_id)
    if not _receives_work(claim.worker):
        raise Conflict("This expert's account is no longer active")
    if reasons := _blockers(db, claim.worker, task):
        raise EligibilityError(reasons)  # something changed since they asked
    return _give(db, admin, task, worker_id, "task.claim_approved")


def reject_claim(db: Session, admin: User, task_id: uuid.UUID, worker_id: uuid.UUID) -> Assignment:
    task, claim = _pending_claim(db, task_id, worker_id)
    claim.status = "rejected"
    db.flush()
    if not assignments_repo.claims(db, task.id):
        task.status = AssignmentStatus.OFFERED
    audit.record(db, actor_id=admin.id, action="task.claim_rejected", entity_type="assignment", entity_id=task.id,
                 meta={"worker_id": str(worker_id)})
    db.commit()
    return assignments_repo.get_task(db, task.id) or task


def _person(db: Session, user: User) -> dict:
    from app.services import reviews

    quality = reviews.quality_for(db, user)
    active = assignments_repo.for_worker(db, user.id, (AssignmentStatus.IN_PROGRESS, AssignmentStatus.RETURNED))
    return {"id": str(user.id), "name": user.full_name, "email": user.email, "role": user.role.value, "quality": quality.index,
            "scored_jobs": quality.scored_jobs, "active_tasks": len(active)}  # fmt: skip


def _blockers(db: Session, worker: User, task: Assignment) -> list[str]:
    """What stops this worker from taking the task. Written for the worker; reworded for the admin reading it."""
    reasons = eligibility.check(db, worker=worker, profile=worker.worker_profile, order=task.order, role=task.role, readiness=False)
    return [r.replace("Your profile", "Profile").replace("You transcribed", "Transcribed") for r in reasons]


def claimants(db: Session, task: Assignment) -> list[dict]:
    """Workers waiting for an answer on this task, first to ask first."""
    return [
        _person(db, c.worker)
        | {
            "claimed_at": c.claimed_at,
            "blockers": _blockers(db, c.worker, task) if _receives_work(c.worker) else ["Account is not active"],
        }
        for c in assignments_repo.claims(db, task.id)
    ]


def people_for_task(db: Session, task_id: uuid.UUID) -> dict:
    """Who claimed the task, and every worker with what still stops them from taking it."""
    task = assignments_repo.get_task(db, task_id)
    if task is None:
        raise NotFound("Task not found")
    workers = db.scalars(
        select(User).where(User.role.in_(WORKER_ROLES | ADMIN_ROLES), User.status == UserStatus.ACTIVE).order_by(User.full_name)
    )
    result = {
        "claims": claimants(db, task),
        "workers": [
            _person(db, w) | {"blockers": _blockers(db, w, task)} | routing.rank(db,w,task.order)
            for w in workers if _receives_work(w)
        ],
    }
    result["workers"].sort(key=lambda w: (bool(w["blockers"]), -w["rank_score"], w["name"]))
    return result


def finalize_proofreading(db: Session, admin: User, task_id: uuid.UUID, *, approve: bool, note: str | None = None) -> Assignment:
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
            from app.models.enums import RedactionStatus
            from app.services.redaction_workflow import _latest, current_hash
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
        task.return_note = (note or "").strip() or None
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
    if certification_required and (transcript_type or order.transcript_type).value == "plain_verbatim":
        raise DomainError("Plain verbatim cannot be certified")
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
        order.certification_required = certification_required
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
