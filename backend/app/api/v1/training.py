"""Expert qualification, server attempts and training acknowledgement."""
import uuid
from decimal import Decimal
from typing import Literal

from fastapi import APIRouter
from pydantic import AwareDatetime, BaseModel, Field
from sqlalchemy import select

from app import audit
from app.api.v1.social import serial
from app.core.errors import Conflict, NotFound
from app.models import (
    Assignment,
    McqAssessmentSet,
    ModuleCompletion,
    ResourceAcknowledgement,
    ResourceNote,
    User,
)
from app.models.enums import AssignmentRole, AssignmentStatus, OrderStatus
from app.security.rbac import CurrentAdmin, CurrentWorker, DbSession, require_permission
from app.services import assessment_attempts, assessments, eligibility, intake, qualification

router=APIRouter(tags=["qualification and training"])
class DraftIn(BaseModel):
    answers:dict[str,str]=Field(default_factory=dict,max_length=100)
    segments:dict[str,list[dict]]=Field(default_factory=dict,max_length=100)

@router.get("/worker/assessments/{set_id}/attempt")
def attempt(set_id:uuid.UUID,expert:CurrentWorker,db:DbSession):
    row=assessment_attempts.latest(db,expert.id,set_id)
    if row is None:
        assessments.questions_for_taking(db,expert,set_id)
        row=assessment_attempts.latest(db,expert.id,set_id)
    return assessment_attempts.public(row)

@router.put("/worker/assessments/{set_id}/draft")
def draft(set_id:uuid.UUID,body:DraftIn,expert:CurrentWorker,db:DbSession):
    return assessment_attempts.save(db,expert,set_id,body.answers,body.segments)

@router.post("/worker/assessments/{set_id}/practical-assistance")
def assistance(set_id:uuid.UUID,expert:CurrentWorker,db:DbSession):
    from app.core.errors import Forbidden
    row=assessment_attempts.latest(db,expert.id,set_id)
    if row is None or row.submitted_at:raise Conflict("Start an active practical first")
    if any(q.get('details',{}).get('practical_mode','manual')!='assisted' for q in row.question_snapshot):
        audit.record(db,actor_id=expert.id,action="assessment.manual_assistance_denied",entity_type="assessment_attempt",entity_id=row.id)
        db.commit();raise Forbidden("Assistance is disabled for this practical")
    from dataclasses import asdict
    from types import SimpleNamespace

    from app.core.adapters import transcription
    from app.core.config import get_settings
    from app.security.signing import presign_download
    from app.services import ai_controls, assessment_practical
    if not ai_controls.worker_can_use_ai(db,expert):raise Forbidden("Assistance is disabled for your account")
    if row.deadline and assessment_attempts.aware(row.deadline)<=assessment_attempts.datetime.now(assessment_attempts.UTC):raise Conflict("This attempt has ended")
    key=get_settings().ai_default_model
    context=SimpleNamespace(ai_authorized=True,external_ai_authorized=False,reference="assessment")
    try:adapter=transcription.adapter_for(context,key)
    except (transcription.AiNotPermitted,RuntimeError) as exc:raise Conflict(str(exc)) from exc
    transcripts={}
    for q in row.question_snapshot:
        audio=assessment_practical.audio_for(db,set_id,q.get('details',{}).get('audio_id'))
        if audio.scan_status!='clean':raise Conflict("Audio has not passed scanning")
        result=adapter.transcribe(presign_download(audio.r2_key))
        transcripts[q['id']]=[asdict(segment) for segment in result.segments]
    row.segments={**row.segments,**transcripts}
    audit.record(db,actor_id=expert.id,action="assessment.assistance_used",entity_type="assessment_attempt",entity_id=row.id,meta={"model":key})
    db.commit();return transcripts


class MilestoneIn(BaseModel):
    milestone:Literal['theory','manual_practical','assisted_practical','supervised']
    result_id:uuid.UUID|None=None
    assignment_id:uuid.UUID|None=None
    evidence:str=Field(min_length=10,max_length=5000)

@router.get('/admin/workers/{worker_id}/qualification-evidence',dependencies=[require_permission('workers.view')])
def evidence(worker_id:uuid.UUID,_:CurrentAdmin,db:DbSession):
    from app.models import McqResult
    return {'results':[{'id':str(r.id),'title':r.title_snapshot,'type':r.assessment_type,'score':str(r.score_pct)} for r in db.scalars(select(McqResult).where(McqResult.worker_id==worker_id,McqResult.passed.is_(True)).order_by(McqResult.completed_at.desc()))], 'tasks':[{'id':str(t.id),'name':t.order.matter_name} for t in db.scalars(select(Assignment).where(Assignment.worker_id==worker_id,Assignment.supervised.is_(True)))]}

@router.get("/admin/workers/{worker_id}/qualification",dependencies=[require_permission('workers.view')])
def progress(worker_id:uuid.UUID,_:CurrentAdmin,db:DbSession):
    worker=db.get(User,worker_id)
    if worker is None or worker.worker_profile is None:raise NotFound("Expert not found")
    return {"previously_approved":worker.worker_profile.previously_approved,"milestones":worker.worker_profile.qualification or {}}

@router.get("/worker/qualification")
def own_progress(expert:CurrentWorker,db:DbSession):
    profile=expert.worker_profile
    return {"previously_approved":bool(profile and profile.previously_approved),"milestones":profile.qualification if profile else {},"blockers":qualification.blockers(profile) if profile else ['Create your profile']}

@router.post("/admin/workers/{worker_id}/qualification",dependencies=[require_permission('workers.edit')])
def sign_off(worker_id:uuid.UUID,body:MilestoneIn,admin:CurrentAdmin,db:DbSession):
    worker=db.get(User,worker_id)
    if worker is None:raise NotFound("Expert not found")
    return qualification.approve(db,admin,worker,body)

class SupervisedIn(BaseModel):
    order_id:uuid.UUID
    due_at:AwareDatetime
    estimated_pay:Decimal=Field(ge=0,le=100000,decimal_places=2)
    currency:str=Field(default='USD',pattern=r'^[A-Z]{3}$')

@router.post('/admin/workers/{worker_id}/supervised-task',dependencies=[require_permission('tasks.assign')])
def supervised(worker_id:uuid.UUID,body:SupervisedIn,admin:CurrentAdmin,db:DbSession):
    worker=db.get(User,worker_id)
    if worker is None:raise NotFound('Expert not found')
    order=intake.owned_order(db,admin,body.order_id,lock=True)
    reasons=eligibility.check(db,worker=worker,profile=worker.worker_profile,order=order,role=AssignmentRole.TRANSCRIBER,readiness=False,supervised=True)
    if reasons:raise Conflict('; '.join(reasons))
    if db.scalar(select(Assignment.id).where(Assignment.order_id==order.id,Assignment.role==AssignmentRole.TRANSCRIBER,Assignment.status!=AssignmentStatus.DECLINED)):raise Conflict('This order already has a transcriber')
    intake.require_payment(db,order);intake.require_recordings(db,order)
    row=Assignment(order_id=order.id,worker_id=worker.id,role=AssignmentRole.TRANSCRIBER,supervised=True,status=AssignmentStatus.OFFERED,published=True,due_at=body.due_at,estimated_pay=body.estimated_pay,pay_currency=body.currency)
    order.status=OrderStatus.ASSIGNED
    db.add(row);db.flush();audit.record(db,actor_id=admin.id,action='qualification.supervised_assigned',entity_type='assignment',entity_id=row.id,meta={'name':worker.full_name})
    db.commit();return {'id':str(row.id)}

@router.post('/worker/resources/{identity}/acknowledge')
def acknowledge(identity:uuid.UUID,expert:CurrentWorker,db:DbSession):
    row=db.get(ResourceNote,identity)
    if row is None or row.audience!='worker' or not row.is_published:raise NotFound('Resource not found')
    digest,snapshot=qualification.fingerprint(row)
    existing=db.scalar(select(ResourceAcknowledgement).where(ResourceAcknowledgement.worker_id==expert.id,ResourceAcknowledgement.resource_id==identity,ResourceAcknowledgement.snapshot_hash==digest))
    if existing:return serial(existing)
    item=ResourceAcknowledgement(worker_id=expert.id,resource_id=identity,snapshot_hash=digest,snapshot=snapshot);db.add(item);db.flush()
    audit.record(db,actor_id=expert.id,action='resource.acknowledged',entity_type='resource',entity_id=identity,meta={'title':row.title})
    db.commit();return serial(item)

class ModuleIn(BaseModel):
    module_key:str=Field(min_length=1,max_length=100)
    evidence:dict=Field(default_factory=dict)

@router.post('/admin/workers/{worker_id}/modules',dependencies=[require_permission('workers.edit')])
def module(worker_id:uuid.UUID,body:ModuleIn,admin:CurrentAdmin,db:DbSession):
    if worker_id==admin.id:raise Conflict('An independent reviewer records module completion')
    if db.get(User,worker_id) is None:raise NotFound('Expert not found')
    item=ModuleCompletion(worker_id=worker_id,module_key=body.module_key,evidence=body.evidence,approved_by=admin.id);db.add(item);db.flush()
    audit.record(db,actor_id=admin.id,action='training.module_completed',entity_type='module_completion',entity_id=item.id,meta={'module':body.module_key})
    db.commit();return serial(item)


@router.get('/worker/assessment-attempts')
def own_attempts(expert:CurrentWorker,db:DbSession):
    from app.models import AssessmentAttempt
    return [{'id':str(a.id),'title':db.get(McqAssessmentSet,a.assessment_id).title,'number':a.number} for a in db.scalars(select(AssessmentAttempt).where(AssessmentAttempt.worker_id==expert.id).order_by(AssessmentAttempt.started_at.desc()))]


@router.post('/admin/workers/{worker_id}/preshift',dependencies=[require_permission('assessments.edit'),require_permission('orders.files')])
def generate_preshift(worker_id:uuid.UUID,admin:CurrentAdmin,db:DbSession):
    from app.services.preshift import generate
    worker=db.get(User,worker_id)
    if worker is None:raise NotFound('Expert not found')
    return generate(db,admin,worker)


@router.get('/admin/qualification-orders', dependencies=[require_permission('tasks.assign'),require_permission('orders.files')])
def qualification_orders(_: CurrentAdmin, db: DbSession):
    from app.models import Order
    return [{"id":str(o.id),"name":o.matter_name or "Untitled order"} for o in db.scalars(select(Order).where(Order.status.in_([OrderStatus.ORDER_RECEIVED,OrderStatus.INTAKE_REVIEW,OrderStatus.ELIGIBILITY_CHECK,OrderStatus.ASSIGNED])).order_by(Order.created_at.desc()).limit(300))]
