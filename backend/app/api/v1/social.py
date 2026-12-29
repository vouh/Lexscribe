"""Publishing approvals, shared rota and acquisition reports."""
import hashlib
import uuid
from datetime import UTC, datetime
from decimal import Decimal
from urllib.parse import urlsplit

from fastapi import APIRouter
from pydantic import AwareDatetime, BaseModel, Field, model_validator
from sqlalchemy import select

from app import audit
from app.api.periods import Period
from app.core.errors import Conflict, Forbidden, NotFound
from app.models import ContentItem, LeadEvent, LeadFollowup, Order, ResearchEntry, RotaShift, User
from app.security.rbac import CurrentAdmin, CurrentUser, DbSession, require_permission
from app.services import access, finance, leads, resources

router=APIRouter(tags=["social operations"])

def serial(row):
    return {c.name: getattr(row,c.name) for c in row.__table__.columns}

def aware(moment):
    return moment.replace(tzinfo=UTC) if moment.tzinfo is None else moment

def inside(moment, period):
    day=aware(moment).astimezone(period["tz"]).date()
    return (not period["start"] or day>=period["start"]) and (not period["end"] or day<=period["end"])

def content(db,user,identity):
    row=db.scalar(select(ContentItem).where(ContentItem.id==identity).with_for_update())
    if not row or (row.owner_id!=user.id and not any(access.can(db,user,p) for p in ("content.review","content.approve")) and not access.is_read_only(db,user)):
        raise NotFound("Content not found")
    return row

def digest(row):
    return hashlib.sha256(f"{row.title}\n{row.body}\n{row.channel}\n{row.campaign}".encode()).hexdigest()

class ContentIn(BaseModel):
    title: str = Field(min_length=1,max_length=200)
    body: str = Field(min_length=1,max_length=30000)
    channel: str = Field(min_length=1,max_length=80)
    campaign: str | None = Field(default=None,max_length=100)

class TransitionIn(BaseModel):
    evidence: str = Field(default="",max_length=5000)
    scheduled_at: AwareDatetime | None = None
    published_url: str | None = Field(default=None,max_length=1000)

@router.get("/admin/content",dependencies=[require_permission("content.view")])
def listing(user:CurrentAdmin,db:DbSession):
    stmt=select(ContentItem)
    if not access.is_read_only(db,user) and not access.can(db,user,"content.review","content.approve"):
        stmt=stmt.where(ContentItem.owner_id==user.id)
    return [serial(row) for row in db.scalars(stmt.order_by(ContentItem.created_at.desc()))]

@router.post("/admin/content",dependencies=[require_permission("content.edit")])
def create(body:ContentIn,user:CurrentAdmin,db:DbSession):
    row=ContentItem(**body.model_dump(),owner_id=user.id);db.add(row);db.flush()
    audit.record(db,actor_id=user.id,action="content.created",entity_type="content",entity_id=row.id,meta={"title":row.title})
    db.commit();return serial(row)

@router.put("/admin/content/{identity}",dependencies=[require_permission("content.edit")])
def edit(identity:uuid.UUID,body:ContentIn,user:CurrentAdmin,db:DbSession):
    row=content(db,user,identity)
    for key,value in body.model_dump().items():setattr(row,key,value)
    row.version+=1;row.status="draft";row.approved_version=None;row.approved_hash=None;row.scheduled_at=None;row.published_url=None
    audit.record(db,actor_id=user.id,action="content.changed",entity_type="content",entity_id=row.id,meta={"title":row.title,"version":row.version})
    db.commit();return serial(row)

@router.post("/admin/content/{identity}/{action}",dependencies=[require_permission("content.view")])
def transition(identity:uuid.UUID,action:str,body:TransitionIn,user:CurrentAdmin,db:DbSession):
    row=content(db,user,identity)
    choices={"submit":("draft","lead_review","content.edit"),"review":("lead_review","final_approval","content.review"),"approve":("final_approval","approved","content.approve"),"schedule":("approved","scheduled","content.edit"),"publish":("scheduled","published","content.edit")}
    if action not in choices:raise NotFound("Action not found")
    before,after,permission=choices[action]
    if not access.can(db,user,permission):raise Forbidden("This action needs approval permission")
    if row.status!=before:raise Conflict(f"Content must be {before.replace('_',' ')} first")
    if action in {"review","approve"}:
        if not body.evidence.strip():raise Conflict("Add review evidence")
        row.approvals=[*row.approvals,{"action":action,"version":row.version,"hash":digest(row),"body":row.body,"title":row.title,"channel":row.channel,"evidence":body.evidence,"by":str(user.id),"at":datetime.now(UTC).isoformat()}]
    if action=="approve":row.approved_version=row.version;row.approved_hash=digest(row)
    if action in {"schedule","publish"} and (row.approved_version!=row.version or row.approved_hash!=digest(row)):raise Conflict("Approve the current version first")
    if action=="schedule":
        if not body.scheduled_at:raise Conflict("Choose a publication time")
        row.scheduled_at=body.scheduled_at
    if action=="publish":
        if not body.published_url or urlsplit(body.published_url).scheme!="https" or not urlsplit(body.published_url).netloc:raise Conflict("Add the published HTTPS URL")
        row.published_url=body.published_url
    row.status=after
    audit.record(db,actor_id=user.id,action="content."+after,entity_type="content",entity_id=row.id,meta={"title":row.title,"version":row.version})
    db.commit();return serial(row)

class ShiftIn(BaseModel):
    person_id:uuid.UUID
    backup_id:uuid.UUID|None=None
    starts_at:AwareDatetime
    ends_at:AwareDatetime
    pod:str=Field(min_length=1,max_length=80)
    channel:str=Field(min_length=1,max_length=80)
    @model_validator(mode="before")
    @classmethod
    def chicago(cls,values):
        from zoneinfo import ZoneInfo
        if isinstance(values,dict):
            values=dict(values)
            for source,target in (("starts_local","starts_at"),("ends_local","ends_at")):
                if source in values:
                    local=datetime.fromisoformat(values[source])
                    if local.tzinfo is not None:raise ValueError("Use Chicago local time")
                    zoned=local.replace(tzinfo=ZoneInfo("America/Chicago"))
                    if zoned.astimezone(UTC).astimezone(ZoneInfo("America/Chicago")).replace(tzinfo=None)!=local:raise ValueError("This Chicago time does not exist because of daylight saving")
                    values[target]=zoned.astimezone(UTC)
        return values
    @model_validator(mode="after")
    def valid(self):
        if self.ends_at<=self.starts_at:raise ValueError("End must follow start")
        if self.person_id==self.backup_id:raise ValueError("Choose a different backup")
        return self

@router.get("/admin/rota",dependencies=[require_permission("rota.view")])
def rota(_:CurrentAdmin,db:DbSession,period:Period):
    return [serial(s) for s in db.scalars(select(RotaShift).order_by(RotaShift.starts_at)) if inside(s.starts_at,period)]

@router.get("/worker/rota")
def my_rota(user:CurrentUser,db:DbSession):
    mine=(RotaShift.person_id==user.id)|(RotaShift.backup_id==user.id)
    rows=db.scalars(select(RotaShift).where(mine,RotaShift.ends_at>=datetime.now(UTC)).order_by(RotaShift.starts_at).limit(50))
    return [{"id":str(s.id),"starts_at":s.starts_at,"ends_at":s.ends_at,"pod":s.pod,"channel":s.channel,"backup":s.person_id!=user.id} for s in rows]

def _check_people(db,body,except_id=None):
    for identity in filter(None,[body.person_id,body.backup_id]):
        if db.get(User,identity) is None:raise NotFound("Person not found")
    clash=select(RotaShift.id).where(RotaShift.person_id==body.person_id,RotaShift.starts_at<body.ends_at,RotaShift.ends_at>body.starts_at)
    if except_id:clash=clash.where(RotaShift.id!=except_id)
    if db.scalar(clash):raise Conflict("This person already has a shift at that time")

def _shift(db,identity):
    row=db.scalar(select(RotaShift).where(RotaShift.id==identity).with_for_update())
    if row is None:raise NotFound("Shift not found")
    return row

@router.put("/admin/rota/{identity}",dependencies=[require_permission("rota.edit")])
def edit_shift(identity:uuid.UUID,body:ShiftIn,user:CurrentAdmin,db:DbSession):
    row=_shift(db,identity);_check_people(db,body,row.id)
    for key,value in body.model_dump().items():setattr(row,key,value)
    audit.record(db,actor_id=user.id,action="rota.updated",entity_type="rota",entity_id=row.id)
    db.commit();return serial(row)

@router.delete("/admin/rota/{identity}",status_code=204,dependencies=[require_permission("rota.edit")])
def delete_shift(identity:uuid.UUID,user:CurrentAdmin,db:DbSession):
    row=_shift(db,identity)
    audit.record(db,actor_id=user.id,action="rota.deleted",entity_type="rota",entity_id=row.id)
    db.delete(row);db.commit()

@router.post("/admin/rota",dependencies=[require_permission("rota.edit")])
def create_shift(body:ShiftIn,user:CurrentAdmin,db:DbSession):
    _check_people(db,body)
    row=RotaShift(**body.model_dump());db.add(row);db.flush()
    audit.record(db,actor_id=user.id,action="rota.created",entity_type="rota",entity_id=row.id)
    db.commit();return serial(row)

class ResearchIn(BaseModel):
    topic:str=Field(min_length=1,max_length=200)
    source_url:str=Field(pattern=r"^https://",max_length=1000)
    findings:str=Field(min_length=1,max_length=20000)

@router.get("/admin/research",dependencies=[require_permission("content.view")])
def research(user:CurrentAdmin,db:DbSession,period:Period):
    rows=list(db.scalars(select(ResearchEntry).order_by(ResearchEntry.created_at.desc())))
    rows=[r for r in rows if inside(r.created_at,period) and (r.owner_id==user.id or leads.team(db,user))]
    return {"entries":[serial(r) for r in rows],"weeks":[{"week":week,"entries":sum(r.week==week for r in rows),"topics":[r.topic for r in rows if r.week==week]} for week in sorted({r.week for r in rows},reverse=True)]}

@router.post("/admin/research",dependencies=[require_permission("content.edit")])
def add_research(body:ResearchIn,user:CurrentAdmin,db:DbSession):
    row=ResearchEntry(**body.model_dump(),owner_id=user.id,week=datetime.now(UTC).strftime("%G-W%V"));db.add(row);db.flush()
    audit.record(db,actor_id=user.id,action="research.created",entity_type="research",entity_id=row.id,meta={"topic":row.topic})
    db.commit();return serial(row)

@router.get("/admin/acquisition",dependencies=[require_permission("leads.view")])
def acquisition(user:CurrentAdmin,db:DbSession,period:Period):
    rows=list(db.scalars(leads.query(db,user)))
    ids={r.id for r in rows}
    by_id={r.id:r for r in rows}
    orders={o.id:o for o in db.scalars(select(Order).where(Order.lead_id.in_(ids)))} if ids else {}
    payments=[p for p in finance._received(db) if p["quote"].order_id in orders and inside(p["at"],period)]
    groups={}
    for row in rows:
        key=(row.channel,row.campaign or "")
        group=groups.setdefault(key,{"channel":key[0],"campaign":key[1],"leads":[],"revenue":Decimal(0),"deposits":0,"fully_paid":0})
        if inside(row.created_at,period):group["leads"].append(str(row.id))
    for payment in payments:
        lead=by_id[orders[payment["quote"].order_id].lead_id];g=groups[(lead.channel,lead.campaign or "")]
        g["revenue"]+=payment["amount"];g["deposits"]+=payment["part"]=="First half"
        g["fully_paid"]+=payment["part"] in {"Second half","Full payment"}
    pending=[f for f in db.scalars(select(LeadFollowup).where(LeadFollowup.lead_id.in_(ids),LeadFollowup.status=="pending")) if aware(f.due_at)<datetime.now(UTC) and inside(f.due_at,period) and not by_id[f.lead_id].opted_out] if ids else []
    response=[(aware(r.first_response_at)-aware(r.created_at)).total_seconds()/3600 for r in rows if r.first_response_at and inside(r.first_response_at,period)]
    quoted={str(e.lead_id) for e in db.scalars(select(LeadEvent).where(LeadEvent.lead_id.in_(ids),LeadEvent.kind=="order_status",LeadEvent.detail["status"].as_string()=="quotation")) if inside(e.created_at,period)} if ids else set()
    return {"qualified":[str(r.id) for r in rows if r.qualified_at and inside(r.qualified_at,period)],"quoted":sorted(quoted),"won":[str(r.id) for r in rows if r.first_payment_at and inside(r.first_payment_at,period)],"overdue_followups":[str(f.lead_id) for f in pending],"response_hours":round(sum(response)/len(response),1) if response else None,"groups":[{**g,"revenue":str(g["revenue"])} for g in groups.values() if g["leads"] or g["revenue"]]}

@router.get("/admin/social-resources",dependencies=[require_permission("leads.view","content.view")])
def social_resources(_:CurrentAdmin,db:DbSession):
    return resources.list_published(db,"social")

@router.get('/admin/operations-people',dependencies=[require_permission('rota.view','workers.view','issues.view','leads.manage')])
def people(_:CurrentAdmin,db:DbSession):
    from app.models.enums import UserRole, UserStatus
    return [{'id':str(u.id),'name':u.full_name,'role':u.role.value} for u in db.scalars(select(User).where(User.role!=UserRole.CLIENT,User.status==UserStatus.ACTIVE).order_by(User.full_name))]

@router.get('/admin/social-resources/{identity}/file',dependencies=[require_permission('leads.view','content.view')])
def resource_file(identity:uuid.UUID,user:CurrentAdmin,db:DbSession):
    return resources.file_url(db,user,identity,audience='social')
