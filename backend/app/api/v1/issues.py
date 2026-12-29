"""Private incident reporting, independent decisions and handovers."""
import uuid
from datetime import UTC, datetime
from typing import Literal

from fastapi import APIRouter
from pydantic import BaseModel, Field
from sqlalchemy import select

from app import audit
from app.api.v1.social import serial
from app.core.errors import Conflict, Forbidden, NotFound
from app.models import AssessmentAttempt, Assignment, McqResult, OperationalIssue, Order, ShiftHandover, User
from app.models.enums import ADMIN_ROLES, UserRole
from app.security.rbac import CurrentAdmin, CurrentUser, DbSession, require_permission
from app.services import access, notify
from app.services.operational_alerts import alert

router=APIRouter(tags=['issues and handovers'])
class IssueIn(BaseModel):
    kind:Literal['incident','appeal','qa_escalation','platform_fault']
    title:str=Field(min_length=3,max_length=200)
    description:str=Field(min_length=10,max_length=10000)
    severity:Literal['low','normal','high','critical']='normal'
    order_id:uuid.UUID|None=None
    attempt_id:uuid.UUID|None=None

def _area(user):
    return 'admin' if user.role in ADMIN_ROLES else 'client' if user.role==UserRole.CLIENT else 'worker'

def own_issue(db,user,identity):
    row=db.scalar(select(OperationalIssue).where(OperationalIssue.id==identity).with_for_update())
    if row is None or (row.raised_by!=user.id and not access.can(db,user,'issues.view')):raise NotFound('Issue not found')
    return row

@router.get('/issues')
def listing(user:CurrentUser,db:DbSession):
    stmt=select(OperationalIssue)
    if not access.can(db,user,'issues.view'):stmt=stmt.where(OperationalIssue.raised_by==user.id)
    return [serial(r) for r in db.scalars(stmt.order_by(OperationalIssue.created_at.desc()))]

@router.post('/issues')
def create(body:IssueIn,user:CurrentUser,db:DbSession):
    if user.role==UserRole.CLIENT and body.kind not in {'incident','platform_fault'}:raise Forbidden('Clients can report incidents or platform faults')
    if body.order_id:
        order=db.get(Order,body.order_id)
        authorized=order and (order.client_id==user.id or access.can(db,user,'issues.view') or db.scalar(select(Assignment.id).where(Assignment.order_id==order.id,Assignment.worker_id==user.id)))
        if not authorized:raise NotFound('Order not found')
    if body.kind=='appeal' and not body.attempt_id:raise Conflict('Choose the assessment attempt being appealed')
    snapshot={}
    if body.attempt_id:
        attempt=db.get(AssessmentAttempt,body.attempt_id)
        if not attempt or (attempt.worker_id!=user.id and not access.can(db,user,'assessments.grade')):raise NotFound('Attempt not found')
        if attempt.result_id:
            result=db.get(McqResult,attempt.result_id)
            snapshot={'result_id':str(result.id),'score':str(result.score_pct),'passed':result.passed,'status':result.status,'grading':result.grading_snapshot,'answers':[{'prompt':a.prompt_snapshot,'answer':a.answer_text or a.selected_option_key,'earned':str(a.earned_marks)} for a in result.answers]}
    row=OperationalIssue(**body.model_dump(),raised_by=user.id,original_snapshot=snapshot);db.add(row);db.flush()
    audit.record(db,actor_id=user.id,action='issue.opened',entity_type='issue',entity_id=row.id,meta={'title':row.title,'kind':row.kind})
    # The text stays in the app: the email only says an issue is waiting.
    others=[a for a in notify.admins(db,'operational_alert') if a.id!=user.id]
    alert(db,f'issue:{row.id}',f"A new {row.severity} priority {row.kind.replace('_',' ')} needs an owner.",users=others)
    db.commit();return serial(row)

class DecisionIn(BaseModel):
    owner_id:uuid.UUID|None=None
    status:Literal['open','investigating','resolved']='investigating'
    outcome:Literal['upheld','rejected','resolved']|None=None
    decision:str=Field(default='',max_length=10000)

@router.patch('/admin/issues/{identity}',dependencies=[require_permission('issues.edit')])
def decide(identity:uuid.UUID,body:DecisionIn,admin:CurrentAdmin,db:DbSession):
    row=own_issue(db,admin,identity)
    if body.owner_id:
        owner=db.get(User,body.owner_id)
        if owner is None or not access.can(db,owner,'issues.edit'):raise Conflict('Choose an issue manager')
    if body.status=='resolved':
        if admin.id==row.raised_by:raise Forbidden('Another reviewer must decide your issue')
        if body.outcome is None or len(body.decision.strip())<10:raise Conflict('Record the outcome and decision')
        if row.status=='resolved':return serial(row)
        if row.kind=='platform_fault' and body.outcome=='upheld' and row.attempt_id:
            attempt=db.get(AssessmentAttempt,row.attempt_id)
            if attempt:
                attempt.restored=True
                if attempt.submitted_at is None:attempt.submitted_at=datetime.now(UTC)
        # Appeals retain their original result. Any rescore is recorded separately by assessment marking.
        row.outcome=body.outcome;row.decision=body.decision;row.decided_by=admin.id
    changed=row.status!=body.status
    if body.owner_id and body.owner_id not in (row.owner_id,admin.id):
        alert(db,f'issue-owner:{row.id}:{body.owner_id}','You were made the owner of an issue.',users=[owner])
    row.status=body.status;row.owner_id=body.owner_id or row.owner_id
    if changed:
        raiser=db.get(User,row.raised_by)
        notify.send(db,[raiser],'issue_updated',detail=row.status,href=f'/{_area(raiser)}/issues',actor_id=admin.id)
    audit.record(db,actor_id=admin.id,action='issue.updated',entity_type='issue',entity_id=row.id,meta={'title':row.title,'status':row.status,'outcome':row.outcome})
    db.commit();return serial(row)

class HandoverIn(BaseModel):
    recipient_id:uuid.UUID
    open_work:list[str]=Field(default_factory=list,max_length=100)
    risks:str=Field(min_length=1,max_length=10000)

@router.get('/handovers')
def handovers(user:CurrentUser,db:DbSession):
    stmt=select(ShiftHandover)
    if not access.can(db,user,'issues.view'):stmt=stmt.where((ShiftHandover.sender_id==user.id)|(ShiftHandover.recipient_id==user.id))
    return [{**serial(r),"can_acknowledge":r.recipient_id==user.id} for r in db.scalars(stmt.order_by(ShiftHandover.created_at.desc()))]

@router.post('/handovers')
def hand_over(body:HandoverIn,user:CurrentUser,db:DbSession):
    if user.role==UserRole.CLIENT:raise Forbidden('Handovers are for staff and experts')
    recipient=db.get(User,body.recipient_id)
    if not recipient or recipient.role==UserRole.CLIENT:raise NotFound('Staff member not found')
    row=ShiftHandover(**body.model_dump(),sender_id=user.id);db.add(row);db.flush()
    audit.record(db,actor_id=user.id,action='handover.created',entity_type='handover',entity_id=row.id)
    notify.send(db,[recipient],'handover_received',href=f'/{_area(recipient)}/issues',actor_id=user.id)
    db.commit();return serial(row)

@router.post('/handovers/{identity}/acknowledge')
def acknowledge(identity:uuid.UUID,user:CurrentUser,db:DbSession):
    row=db.scalar(select(ShiftHandover).where(ShiftHandover.id==identity).with_for_update())
    if not row or row.recipient_id!=user.id:raise NotFound('Handover not found')
    if row.acknowledged_at is None:
        row.acknowledged_at=datetime.now(UTC);audit.record(db,actor_id=user.id,action='handover.acknowledged',entity_type='handover',entity_id=row.id)
    db.commit();return serial(row)


@router.get('/handover-people')
def handover_people(user:CurrentUser,db:DbSession):
    from app.models.enums import UserStatus
    if user.role==UserRole.CLIENT:raise Forbidden('Staff access required')
    return [{'id':str(u.id),'name':u.full_name} for u in db.scalars(select(User).where(User.role!=UserRole.CLIENT,User.status==UserStatus.ACTIVE).order_by(User.full_name))]
