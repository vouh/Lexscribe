"""Admin API — assessments, scores, leaderboard, command intel, work history (Dev 2 engines)."""

from __future__ import annotations

import uuid
from datetime import datetime
from decimal import Decimal
from typing import Literal

from fastapi import APIRouter
from pydantic import BaseModel, Field

from app.api.periods import Period
from app.core.errors import Conflict, Forbidden
from app.models.assessments import McqQuestion
from app.models.enums import (
    AssignmentRole,
    AssignmentStatus,
    CaseType,
    DeliveryTier,
    PaymentTierUnit,
    TranscriptType,
    VerbatimMode,
)
from app.repositories import assignments as assignments_repo
from app.schemas.admin_users import (
    ApproveUserIn,
    ManagedUserCreateOut,
    ManagedUserIn,
    ManagedUserOut,
    ManagedUserPatch,
)
from app.schemas.assessments import (
    AssessmentBuilderIn,
    AssessmentSetIn,
    AssessmentSetOut,
    GradeLedgerRow,
    McqQuestionAdminOut,
    McqResultOut,
    ScorePatchIn,
)
from app.schemas.deletion import DeleteIds
from app.schemas.leaderboard import LeaderboardRowOut
from app.schemas.resources import ResourceNoteIn, ResourceNotePatch, ResourceUploadIn
from app.schemas.worker import GlossaryTermOut, OrderSummary, WorkspaceOut
from app.security.rbac import CurrentAdmin, CurrentSuperAdmin, DbSession, require_permission
from app.services import (
    access,
    ai_controls,
    assessments,
    command_intel,
    commercial_settings,
    leaderboard,
    pay_engine,
    payment_tiers,
    tasks,
    transcripts,
    wallets,
    work_history,
)
from app.services import users as user_admin

router = APIRouter(prefix="/admin", tags=["admin"])


class AiAccessIn(BaseModel):
    enabled: bool


@router.get("/ai-access", dependencies=[require_permission("settings.view")])
def get_ai_access(_: CurrentAdmin, db: DbSession) -> dict[str, bool]:
    return {"enabled": ai_controls.global_enabled(db)}


@router.put("/ai-access", dependencies=[require_permission("settings.edit")])
def put_ai_access(body: AiAccessIn, admin: CurrentAdmin, db: DbSession) -> dict[str, bool]:
    return ai_controls.set_global(db, admin=admin, enabled=body.enabled)


class ClientAudioRateIn(BaseModel):
    rate_per_audio_minute: Decimal = Field(ge=0, max_digits=10, decimal_places=4)


@router.get("/commercial-settings/client-rate", dependencies=[require_permission("finance.view")])
def get_client_rate(_: CurrentAdmin, db: DbSession) -> dict:
    return commercial_settings.public_pricing(db)


@router.put("/commercial-settings/client-rate", dependencies=[require_permission("finance.edit")])
def put_client_rate(body: ClientAudioRateIn, admin: CurrentAdmin, db: DbSession) -> dict:
    return commercial_settings.set_client_audio_minute_rate(db, admin=admin, rate=body.rate_per_audio_minute)


# ---- Task publishing and claim review ----


class TaskCreateIn(BaseModel):
    order_id: uuid.UUID
    role: AssignmentRole = AssignmentRole.TRANSCRIBER
    due_at: datetime
    worker_id: uuid.UUID | None = None
    estimated_pay: Decimal = Field(ge=0)
    pay_currency: str = Field(default="USD", min_length=3, max_length=3)


class TaskAssignIn(BaseModel):
    worker_id: uuid.UUID


class TaskPublishedIn(BaseModel):
    published: bool


class ProofreadingFinalizeIn(BaseModel):
    approve: bool
    note: str | None = Field(default=None, max_length=5000)  # what to change, when sending it back
    push: bool = False  # also send it to the client


class OrderDetailsPatch(BaseModel):
    matter_name: str | None = None
    transcript_type: TranscriptType | None = None
    case_type: CaseType | None = None
    delivery_tier: DeliveryTier | None = None
    verbatim_mode: VerbatimMode | None = None
    timestamps_required: bool | None = None
    certification_required: bool | None = None
    redacted_copy_required: bool | None = None
    ai_authorized: bool | None = None
    external_ai_authorized: bool | None = None
    max_ai_runs: int | None = None
    proceeding_type: str | None = None
    timestamp_mode: str | None = None
    timestamp_interval_seconds: int | None = Field(default=None, ge=1, le=3600)
    protected_identities: dict[str, str] | None = None
    protect_identities: bool | None = None
    template_options: dict | None = None
    redaction_categories: list[str] | None = None
    redaction_policy_approved: bool | None = None


class TaskEditIn(BaseModel):
    due_at: datetime | None = None
    estimated_pay: Decimal | None = Field(default=None, ge=0, max_digits=12, decimal_places=2)
    pay_currency: str | None = Field(default=None, pattern=r"^[A-Za-z]{3}$")
    order: OrderDetailsPatch | None = None


class TaskStatusIn(BaseModel):
    status: Literal["open", "assigned", "in_progress", "submitted_qa", "returned", "completed"]


class GlossaryTermIn(BaseModel):
    term: str = Field(min_length=1, max_length=200)
    expansion: str | None = Field(default=None, max_length=2000)
    category: str | None = Field(default=None, max_length=40)


def _task_out(task, db=None, prices=False) -> dict:
    """`prices`: include what the client pays and the margin, for staff whose role allows it."""
    client = None
    if db is not None:
        from app.models import User
        from app.services import intake, operations, stages
        quote = stages.quote_for(db, task.order)
        client = db.get(User, task.order.client_id)
        internal = intake.company_owned(db, task.order)
        net = operations.margin(quote, [task]) if intake.reviewed_quote(quote) and not internal else None
    return {
        **({"client_id": None if internal else str(task.order.client_id),
            "client_name": "LexScribe" if internal else client.full_name if client else None,
            "company_owned": internal,
            "stage": stages.current(db, task.order, quote), "payment_status": quote.payment_status if quote else None,
            # What the client pays. Workers only ever see their own pay.
            "client_price": {"amount": str(quote.amount), "currency": quote.currency} if prices and intake.reviewed_quote(quote) else None,
            "margin": {"amount": net["margin"], "currency": net["currency"], "percent": net["margin_pct"]} if prices and net and net["margin"] is not None else None,
            "delete_blocker": tasks.delete_blocker(db, task),
            "deliveries": intake.deliveries_out(db, task.order)} if db is not None else {}),
        "id": str(task.id),
        "role": task.role.value,
        "status": task.status.value,
        "due_at": task.due_at,
        "order": OrderSummary.model_validate(task.order).model_dump(mode="json"),
        "worker_id": str(task.worker_id) if task.worker_id else None,
        "worker_name": task.worker.full_name if task.worker else None,
        "worker_email": task.worker.email if task.worker else None,
        "estimated_pay": float(task.estimated_pay or 0),
        "pay_currency": task.pay_currency,
        "published": task.published,
        "claim_count": len(assignments_repo.claims(db, task.id)) if db is not None and task.worker_id is None else 0,
    }


@router.get("/tasks/orders", dependencies=[require_permission("tasks.view")])
def task_orders(_: CurrentAdmin, db: DbSession) -> list[dict]:
    from app.models import User

    result = []
    for order in tasks.list_orders(db):
        client = db.get(User, order.client_id)
        result.append({
            **OrderSummary.model_validate(order).model_dump(mode="json"),
            "client_name": client.full_name if client else None,
        })
    return result


@router.get("/tasks", dependencies=[require_permission("tasks.view")])
def admin_tasks(admin: CurrentAdmin, db: DbSession) -> list[dict]:
    prices = access.can(db, admin, *access.PRICES)
    return [_task_out(task, db, prices) for task in tasks.list_tasks(db)]


@router.get("/tasks/claims", dependencies=[require_permission("tasks.view")])
def task_claims(admin: CurrentAdmin, db: DbSession) -> list[dict]:
    """Open tasks workers have asked for, with who asked."""
    prices = access.can(db, admin, *access.PRICES)
    rows = [_task_out(task, db, prices) | {"claims": tasks.claimants(db, task)} for task in tasks.list_tasks(db, claims_only=True)]
    # Whoever has waited longest comes first.
    return sorted((row for row in rows if row["claims"]), key=lambda row: row["claims"][0]["claimed_at"])


@router.get("/tasks/claims/count", dependencies=[require_permission("tasks.view")])
def task_claim_count(_: CurrentAdmin, db: DbSession) -> dict:
    return {"count": assignments_repo.waiting_claims(db)}


@router.post("/tasks", status_code=201, dependencies=[require_permission("tasks.edit")])
def create_task(body: TaskCreateIn, admin: CurrentAdmin, db: DbSession) -> dict:
    task = tasks.create_task(
        db,
        admin=admin,
        order_id=body.order_id,
        role=body.role,
        due_at=body.due_at,
        worker_id=body.worker_id,
        estimated_pay=body.estimated_pay,
        pay_currency=body.pay_currency,
    )
    return _task_out(task)


@router.post("/tasks/delete", dependencies=[require_permission("tasks.delete")])
def delete_tasks(body: DeleteIds, admin: CurrentAdmin, db: DbSession) -> dict:
    return tasks.delete_tasks(db, admin, body.ids)


@router.patch("/tasks/{task_id}", dependencies=[require_permission("tasks.edit")])
def edit_task(task_id: uuid.UUID, body: TaskEditIn, admin: CurrentAdmin, db: DbSession) -> dict:
    order = body.order.model_dump(exclude_unset=True) if body.order else None
    values = body.model_dump(include={"due_at", "estimated_pay", "pay_currency"})
    return _task_out(tasks.edit_task(db, admin, task_id, **values, order=order), db, access.can(db, admin, *access.PRICES))


@router.put("/tasks/{task_id}/published", dependencies=[require_permission("tasks.edit")])
def set_task_published(task_id: uuid.UUID, body: TaskPublishedIn, admin: CurrentAdmin, db: DbSession) -> dict:
    return _task_out(tasks.set_published(db, admin, task_id, body.published), db, access.can(db, admin, *access.PRICES))


@router.put("/tasks/{task_id}/status", dependencies=[require_permission("tasks.edit")])
def set_task_status(task_id: uuid.UUID, body: TaskStatusIn, admin: CurrentAdmin, db: DbSession) -> dict:
    from app.services import task_status

    # Completing approves the transcript and records pay, so it needs the approval permission as well.
    if body.status == "completed" and not access.can(db, admin, "qa.approve"):
        raise Forbidden("Your role does not include approving transcripts")
    return _task_out(task_status.change(db, admin, task_id, body.status), db, access.can(db, admin, *access.PRICES))


@router.get("/tasks/{task_id}/people", dependencies=[require_permission("tasks.assign")])
def task_people(task_id: uuid.UUID, _: CurrentAdmin, db: DbSession) -> dict:
    return tasks.people_for_task(db, task_id)


@router.post("/tasks/{task_id}/assign", dependencies=[require_permission("tasks.assign")])
def assign_task(task_id: uuid.UUID, body: TaskAssignIn, admin: CurrentAdmin, db: DbSession) -> dict:
    return _task_out(tasks.assign_task(db, admin, task_id, body.worker_id), db, access.can(db, admin, *access.PRICES))


@router.post("/tasks/{task_id}/open", dependencies=[require_permission("tasks.assign")])
def open_task(task_id: uuid.UUID, admin: CurrentAdmin, db: DbSession) -> dict:
    return _task_out(tasks.open_task(db, admin, task_id), db, access.can(db, admin, *access.PRICES))


@router.post("/tasks/{task_id}/claims/{worker_id}/approve", dependencies=[require_permission("tasks.assign")])
def approve_task_claim(task_id: uuid.UUID, worker_id: uuid.UUID, admin: CurrentAdmin, db: DbSession) -> dict:
    return _task_out(tasks.approve_claim(db, admin, task_id, worker_id), db, access.can(db, admin, *access.PRICES))


@router.post("/tasks/{task_id}/claims/{worker_id}/reject", dependencies=[require_permission("tasks.assign")])
def reject_task_claim(task_id: uuid.UUID, worker_id: uuid.UUID, admin: CurrentAdmin, db: DbSession) -> dict:
    return _task_out(tasks.reject_claim(db, admin, task_id, worker_id), db, access.can(db, admin, *access.PRICES))


@router.get("/tasks/{task_id}/workspace", response_model=WorkspaceOut, dependencies=[require_permission("tasks.view", "qa.view")])
def proofread_workspace(task_id: uuid.UUID, admin: CurrentAdmin, db: DbSession) -> WorkspaceOut:
    task = assignments_repo.get_task(db, task_id)
    if task is None or task.role != AssignmentRole.PROOFREADER or task.status != AssignmentStatus.SUBMITTED_QA:
        raise Conflict("Proofreading task is not ready for final admin review")
    return transcripts.workspace(db, admin, task_id)


@router.get("/tasks/{task_id}/details", dependencies=[require_permission("tasks.view", "qa.view")])
def task_details(task_id: uuid.UUID, admin: CurrentAdmin, db: DbSession):
    from app import audit
    from app.core.errors import NotFound
    from app.repositories import transcripts as transcript_rows
    from app.services import task_status, transcripts

    task = assignments_repo.get_task(db, task_id)
    if task is None:
        raise NotFound("Task not found")
    speakers = {s.id: s.display_name or f"Speaker {s.label}"
                for s in transcript_rows.speakers_for_order(db, task.order_id)}
    result = {
        "task": _task_out(task, db, access.can(db, admin, *access.PRICES)),
        "status": task_status.choices(db, task),
        "media": transcripts.media_for(db, task).model_dump(mode="json"),
        "segments": [{"id": str(s.id), "start_ms": s.start_ms, "speaker": speakers.get(s.speaker_id), "text": s.text}
                     for s in transcript_rows.segments_for_order(db, task.order_id)],
    }
    audit.record(db, actor_id=admin.id, action="transcript.opened", entity_type="assignment", entity_id=task.id)
    db.commit()
    return result


@router.get("/tasks/{task_id}/summary", dependencies=[require_permission("tasks.view", "qa.view")])
def task_summary(task_id: uuid.UUID, admin: CurrentAdmin, db: DbSession):
    from app.core.errors import NotFound

    task = assignments_repo.get_task(db, task_id)
    if task is None:
        raise NotFound("Task not found")
    return _task_out(task, db, access.can(db, admin, *access.PRICES))


@router.post("/tasks/{task_id}/finalize", dependencies=[require_permission("qa.approve")])
def finalize_proofreading(
    task_id: uuid.UUID, body: ProofreadingFinalizeIn, admin: CurrentAdmin, db: DbSession
) -> dict:
    if body.push and not access.can(db, admin, "orders.send"):
        raise Forbidden("Your role does not include sending transcripts to clients")
    task = tasks.finalize_proofreading(db, admin, task_id, approve=body.approve, note=body.note)
    if body.approve and body.push:
        from app.services import stages

        stages.push(db, admin, task.order)
    return _task_out(task)


@router.patch("/tasks/orders/{order_id}", dependencies=[require_permission("tasks.edit", "orders.edit")])
def patch_task_order(order_id: uuid.UUID, body: OrderDetailsPatch, admin: CurrentAdmin, db: DbSession) -> dict:
    order = tasks.update_order_details(db, admin=admin, order_id=order_id, **body.model_dump(exclude_unset=True))
    return OrderSummary.model_validate(order).model_dump(mode="json")


@router.get("/tasks/orders/{order_id}/protected-identities", dependencies=[require_permission("tasks.view", "orders.view")])
def protected_identities(order_id: uuid.UUID, admin: CurrentAdmin, db: DbSession) -> dict:
    from app import audit
    from app.core.errors import NotFound
    from app.models import Order

    order = db.get(Order, order_id)
    if order is None:
        raise NotFound("Order not found")
    audit.record(db, actor_id=admin.id, action="order.protected_identities_viewed", entity_type="order", entity_id=order_id)
    db.commit()
    return {"identities": order.protected_identities}


@router.get("/tasks/orders/{order_id}/glossary", response_model=list[GlossaryTermOut], dependencies=[require_permission("tasks.view", "orders.view")])
def list_order_glossary(order_id: uuid.UUID, _: CurrentAdmin, db: DbSession) -> list[GlossaryTermOut]:
    return [GlossaryTermOut.model_validate(t) for t in tasks.list_glossary(db, order_id)]


@router.post("/tasks/orders/{order_id}/glossary", response_model=GlossaryTermOut, status_code=201, dependencies=[require_permission("tasks.edit", "orders.edit")])
def add_order_glossary(
    order_id: uuid.UUID, body: GlossaryTermIn, admin: CurrentAdmin, db: DbSession
) -> GlossaryTermOut:
    term = tasks.add_glossary_term(
        db,
        admin=admin,
        order_id=order_id,
        term=body.term,
        expansion=body.expansion,
        category=body.category,
    )
    return GlossaryTermOut.model_validate(term)


@router.delete("/tasks/orders/{order_id}/glossary/{term_id}", dependencies=[require_permission("tasks.edit", "orders.edit")])
def delete_order_glossary(
    order_id: uuid.UUID, term_id: uuid.UUID, admin: CurrentAdmin, db: DbSession
) -> dict:
    tasks.delete_glossary_term(db, admin=admin, order_id=order_id, term_id=term_id)
    return {"ok": True}


# ---- Assessments builder ----


@router.get("/assessments", response_model=list[AssessmentSetOut], dependencies=[require_permission("assessments.view")])
def list_assessments(_: CurrentAdmin, db: DbSession) -> list[AssessmentSetOut]:
    return assessments.list_sets(db)


@router.post("/assessments", response_model=AssessmentSetOut, status_code=201, dependencies=[require_permission("assessments.edit")])
def create_assessment(body: AssessmentSetIn, admin: CurrentAdmin, db: DbSession) -> AssessmentSetOut:
    return assessments.create_set(db, admin, body)


@router.get("/assessments/scores", response_model=list[GradeLedgerRow], dependencies=[require_permission("assessments.view")])
def assessment_scores(_: CurrentAdmin, db: DbSession) -> list[GradeLedgerRow]:
    return assessments.grade_ledger(db)


@router.patch("/assessments/results/{result_id}/score", response_model=McqResultOut, dependencies=[require_permission("assessments.grade")])
def patch_assessment_score(
    result_id: uuid.UUID, body: ScorePatchIn, _: CurrentAdmin, db: DbSession
) -> McqResultOut:
    return assessments.patch_score(db, result_id, body.score_pct)


@router.patch("/assessments/{set_id}", response_model=AssessmentSetOut, dependencies=[require_permission("assessments.edit")])
def update_assessment(set_id: uuid.UUID, body: AssessmentSetIn, _: CurrentAdmin, db: DbSession) -> AssessmentSetOut:
    return assessments.update_set(db, set_id, body)


@router.get("/assessments/{set_id}/questions", response_model=list[McqQuestionAdminOut], dependencies=[require_permission("assessments.view")])
def list_questions(set_id: uuid.UUID, _: CurrentAdmin, db: DbSession) -> list[McqQuestionAdminOut]:
    return [_q_out(q) for q in assessments.list_questions(db, set_id)]


@router.put("/assessments/{set_id}/builder", response_model=AssessmentSetOut, dependencies=[require_permission("assessments.edit")])
def save_assessment_builder(
    set_id: uuid.UUID, body: AssessmentBuilderIn, _: CurrentAdmin, db: DbSession
) -> AssessmentSetOut:
    return assessments.save_builder(db, set_id, body)


def _q_out(q: McqQuestion) -> McqQuestionAdminOut:
    return McqQuestionAdminOut(
        id=q.id,
        prompt=q.prompt,
        options=q.options or [],
        correct_option_key=q.correct_option_key,
        details=q.details or {},
        sort_order=q.sort_order,
        marks=float(q.marks),
    )


# ---- Leaderboard ----


@router.get("/leaderboard", response_model=list[LeaderboardRowOut], dependencies=[require_permission("workers.view")])
def admin_leaderboard(admin: CurrentAdmin, db: DbSession) -> list[LeaderboardRowOut]:
    return [
        LeaderboardRowOut.model_validate(r)
        for r in leaderboard.build(db, viewer=admin)
    ]


# ---- Command intel (CEO-style, transcription KPIs only) ----


@router.get("/command-intel", dependencies=[require_permission("tasks.view")])
def get_command_intel(_: CurrentAdmin, db: DbSession) -> dict:
    return command_intel.snapshot(db)


# ---- Work history ----


@router.get("/work-history", dependencies=[require_permission("history.view")])
def admin_work_history(_: CurrentAdmin, db: DbSession, limit: int = 100, offset: int = 0) -> list[dict]:
    return work_history.list_for_admin(db, limit=limit, offset=offset)


# ---- Payment tiers ----


class TierCreateIn(BaseModel):
    name: str
    currency: str = "USD"
    rate: Decimal
    unit: PaymentTierUnit = PaymentTierUnit.PER_TASK
    description: str | None = None


class TierUpdateIn(BaseModel):
    name: str | None = None
    currency: str | None = None
    rate: Decimal | None = None
    unit: PaymentTierUnit | None = None
    is_active: bool | None = None
    description: str | None = None


class TierAssignIn(BaseModel):
    worker_ids: list[uuid.UUID]


@router.get("/payment-tiers", dependencies=[require_permission("finance.view")])
def list_payment_tiers(_: CurrentAdmin, db: DbSession, active_only: bool = False) -> list[dict]:
    return payment_tiers.list_tiers(db, active_only=active_only)


@router.post("/payment-tiers", status_code=201, dependencies=[require_permission("finance.edit")])
def create_payment_tier(body: TierCreateIn, admin: CurrentAdmin, db: DbSession) -> dict:
    return payment_tiers.create_tier(
        db,
        admin=admin,
        name=body.name,
        currency=body.currency,
        rate=body.rate,
        unit=body.unit,
        description=body.description,
    )


@router.patch("/payment-tiers/{tier_id}", dependencies=[require_permission("finance.edit")])
def update_payment_tier(tier_id: uuid.UUID, body: TierUpdateIn, admin: CurrentAdmin, db: DbSession) -> dict:
    return payment_tiers.update_tier(db, tier_id, admin=admin, **body.model_dump(exclude_unset=True))


@router.post("/payment-tiers/{tier_id}/assign", dependencies=[require_permission("finance.edit")])
def assign_payment_tier(tier_id: uuid.UUID, body: TierAssignIn, _: CurrentAdmin, db: DbSession) -> dict:
    return payment_tiers.assign_workers(db, tier_id, body.worker_ids)


@router.post("/payment-tiers/unassign", dependencies=[require_permission("finance.edit")])
def unassign_payment_tier(body: TierAssignIn, _: CurrentAdmin, db: DbSession) -> dict:
    return payment_tiers.unassign_workers(db, body.worker_ids)


# ---- Wallets / finance ----


class WalletAdjustIn(BaseModel):
    worker_id: uuid.UUID
    amount: Decimal = Field(max_digits=12, decimal_places=2)
    note: str | None = None


class WalletPayoutIn(BaseModel):
    worker_id: uuid.UUID
    amount: Decimal = Field(gt=0, max_digits=12, decimal_places=2)
    note: str | None = None


class PushPayableIn(BaseModel):
    worker_ids: list[uuid.UUID] | None = None


@router.get("/worker-pay", dependencies=[require_permission("finance.view")])
def worker_pay(_: CurrentAdmin, db: DbSession, period: Period) -> dict:
    return pay_engine.overview(db, **period)


@router.get("/worker-pay/{worker_id}", dependencies=[require_permission("finance.view")])
def worker_pay_statement(worker_id: uuid.UUID, _: CurrentAdmin, db: DbSession, period: Period) -> dict:
    return pay_engine.statement(db, worker_id, **period)


@router.get("/wallets", dependencies=[require_permission("finance.view")])
def list_wallets(_: CurrentAdmin, db: DbSession) -> list[dict]:
    return wallets.list_all(db)


@router.get("/wallets/{worker_id}/transactions", dependencies=[require_permission("finance.view")])
def worker_wallet_txs(worker_id: uuid.UUID, _: CurrentAdmin, db: DbSession) -> list[dict]:
    return wallets.list_transactions(db, worker_id)


@router.post("/wallets/adjustments", dependencies=[require_permission("finance.pay")])
def wallet_adjustment(body: WalletAdjustIn, admin: CurrentAdmin, db: DbSession) -> dict:
    return wallets.adjust(db, admin=admin, worker_id=body.worker_id, amount=body.amount, note=body.note)


@router.post("/wallets/payouts", dependencies=[require_permission("finance.pay")])
def wallet_payout(body: WalletPayoutIn, admin: CurrentAdmin, db: DbSession) -> dict:
    return wallets.record_payout(db, admin=admin, worker_id=body.worker_id, amount=body.amount, note=body.note)


@router.post("/wallets/push-payable", dependencies=[require_permission("finance.pay")])
def push_payable_to_wallets(body: PushPayableIn, admin: CurrentAdmin, db: DbSession) -> dict:
    return wallets.push_payable(db, admin=admin, worker_ids=body.worker_ids)


@router.post("/wallets/credit-record/{record_id}", dependencies=[require_permission("finance.pay")])
def credit_one_record(record_id: uuid.UUID, admin: CurrentAdmin, db: DbSession) -> dict:
    return wallets.credit_payroll_record(db, admin=admin, record_id=record_id)


# ---- Users & roles (WAP-style: admins create/approve/change; super_admin can assign admin) ----


@router.get("/users", response_model=list[ManagedUserOut], dependencies=[require_permission("users.view", "clients.view", "tasks.view", "support.view")])
def list_users(admin: CurrentAdmin, db: DbSession) -> list[ManagedUserOut]:
    """Without "View accounts", staff accounts are left out: the other pages only need clients and workers."""
    rows = user_admin.list_users(db)
    if access.can(db, admin, "users.view"):
        return rows
    return [row for row in rows if row.role not in ("admin", "super_admin")]


@router.post("/users", response_model=ManagedUserCreateOut, status_code=201, dependencies=[require_permission("users.edit")])
def create_user(body: ManagedUserIn, admin: CurrentAdmin, db: DbSession) -> ManagedUserCreateOut:
    return user_admin.create_user(db, admin, body)


@router.post("/users/delete")
def delete_users(body: DeleteIds, admin: CurrentSuperAdmin, db: DbSession) -> dict:
    return user_admin.delete_users(db, admin, body.ids)


@router.patch("/users/{user_id}", response_model=ManagedUserOut, dependencies=[require_permission("users.edit")])
def update_user(user_id: uuid.UUID, body: ManagedUserPatch, admin: CurrentAdmin, db: DbSession) -> ManagedUserOut:
    return user_admin.update_user(db, admin, user_id, body)


@router.post("/users/{user_id}/approve", response_model=ManagedUserOut, dependencies=[require_permission("users.edit")])
def approve_user(user_id: uuid.UUID, body: ApproveUserIn, admin: CurrentAdmin, db: DbSession) -> ManagedUserOut:
    return user_admin.approve_user(db, admin, user_id, body)


@router.post("/users/{user_id}/reject", dependencies=[require_permission("users.edit")])
def reject_user(user_id: uuid.UUID, admin: CurrentAdmin, db: DbSession) -> dict:
    return user_admin.reject_user(db, admin, user_id)


@router.post("/users/{user_id}/resend-invite", dependencies=[require_permission("users.edit")])
def resend_invite(user_id: uuid.UUID, admin: CurrentAdmin, db: DbSession) -> dict:
    return user_admin.resend_invite(db, admin, user_id)


# ---- Resources (notes for workers; simple CRUD — no extra admin product surface) ----


@router.get("/resources", dependencies=[require_permission("resources.view")])
def list_resources(_: CurrentAdmin, db: DbSession) -> list:
    from app.services import resources

    return resources.list_all(db)


@router.post("/resources", status_code=201, dependencies=[require_permission("resources.edit")])
def create_resource(body: ResourceNoteIn, admin: CurrentAdmin, db: DbSession):
    from app.services import resources

    return resources.create(db, admin, body)


@router.patch("/resources/{note_id}", dependencies=[require_permission("resources.edit")])
def update_resource(note_id: uuid.UUID, body: ResourceNotePatch, admin: CurrentAdmin, db: DbSession):
    from app.services import resources

    return resources.update(db, admin, note_id, body)


@router.delete("/resources/{note_id}", dependencies=[require_permission("resources.delete")])
def delete_resource(note_id: uuid.UUID, admin: CurrentAdmin, db: DbSession) -> dict:
    from app.services import resources

    return resources.delete(db, admin, note_id)


@router.post("/resources/delete", dependencies=[require_permission("resources.delete")])
def delete_resources(body: DeleteIds, admin: CurrentAdmin, db: DbSession) -> dict:
    from app.services import resources

    return resources.delete_many(db, admin, body.ids)


@router.post("/resources/{note_id}/upload", dependencies=[require_permission("resources.edit")])
def resource_upload(note_id: uuid.UUID, body: ResourceUploadIn, admin: CurrentAdmin, db: DbSession):
    from app.services import resources

    return resources.start_upload(db, admin, note_id, body)


@router.post("/resources/{note_id}/upload/complete", dependencies=[require_permission("resources.edit")])
def resource_upload_complete(note_id: uuid.UUID, admin: CurrentAdmin, db: DbSession):
    from app.services import resources

    return resources.finish_upload(db, admin, note_id)


@router.get("/resources/{note_id}/file", dependencies=[require_permission("resources.view")])
def resource_file(note_id: uuid.UUID, admin: CurrentAdmin, db: DbSession):
    from app.services import resources

    return resources.file_url(db, admin, note_id)
