"""Commercial-only pipeline, ownership enforcement and server-side attribution."""
import hashlib
import secrets
from datetime import UTC, datetime, timedelta

from sqlalchemy import select

from app import audit
from app.core.config import get_settings
from app.core.errors import Conflict, DomainError, Forbidden, NotFound
from app.models import ContactMessage, Lead, LeadEvent, LeadFollowup, LeadIntakeToken, Order, User
from app.services import access

STAGES = {"spotted", "contacted", "qualified", "quoted", "won", "nurture", "lost"}

def team(db, user):
    return access.can(db, user, "leads.team") or access.is_read_only(db, user)

def query(db, user):
    stmt = select(Lead).where(Lead.merged_into_id.is_(None))
    return stmt if team(db, user) else stmt.where(Lead.owner_id == user.id)

def owned(db, user, identity, lock=False):
    stmt = query(db, user).where(Lead.id == identity)
    row = db.scalar(stmt.with_for_update() if lock else stmt)
    if row is None: raise NotFound("Lead not found")
    return row

def event(db, row, kind, actor=None, detail=None, key=None):
    if key and db.scalar(select(LeadEvent.id).where(LeadEvent.event_key == key)): return
    db.add(LeadEvent(lead_id=row.id, actor_id=actor.id if actor else None, kind=kind, detail=detail or {}, event_key=key))

def out(db, row, detail=False):
    data = {key: getattr(row,key) for key in ("name","email","company","phone","channel","campaign","stage","commercial_status","notes","opted_out","first_response_at","qualified_at","first_payment_at","created_at")}
    data |= {"id":str(row.id), "owner_id":str(row.owner_id), "client_id":str(row.client_id) if row.client_id else None}
    if detail:
        data["timeline"] = [{"id":str(e.id),"kind":e.kind,"detail":e.detail,"at":e.created_at} for e in db.scalars(select(LeadEvent).where(LeadEvent.lead_id==row.id).order_by(LeadEvent.created_at))]
        data["followups"] = [{"id":str(f.id),"due_at":f.due_at,"note":f.note,"status":f.status} for f in db.scalars(select(LeadFollowup).where(LeadFollowup.lead_id==row.id).order_by(LeadFollowup.due_at))]
        # Deliberately no intake answers, filenames, glossary, identities or transcript content.
        data["orders"] = [{"id":str(o.id),"status":o.status.value} for o in db.scalars(select(Order).where(Order.lead_id==row.id))]
    return data

def create(db,user,body):
    owner = body.owner_id or user.id
    if owner != user.id and not access.can(db,user,"leads.manage"): raise Forbidden("Only a lead manager can assign another owner.")
    if db.get(User,owner) is None: raise NotFound("Owner not found")
    row=Lead(**body.model_dump(exclude={"owner_id"}),owner_id=owner)
    row.email=row.email.strip().lower() if row.email else None
    db.add(row); db.flush(); event(db,row,"created",user)
    audit.record(db,actor_id=user.id,action="lead.created",entity_type="lead",entity_id=row.id,meta={"name":row.name})
    db.commit(); return out(db,row,True)

def update(db,user,identity,body):
    row=owned(db,user,identity,True); changes=body.model_dump(exclude_unset=True)
    if "owner_id" in changes and not access.can(db,user,"leads.manage"): raise Forbidden("Only a lead manager can assign owners.")
    if changes.get("owner_id") and db.get(User,changes["owner_id"]) is None: raise NotFound("Owner not found")
    if changes.get("stage") not in STAGES | {None}: raise DomainError("Choose a valid lead stage")
    if changes.get("stage") == "won" and not row.first_payment_at: raise Conflict("A lead becomes won on its first confirmed payment.")
    if row.first_payment_at and changes.get("stage") not in {None,"won"}: raise Conflict("A won lead keeps its captured-payment history.")
    if any(changes.get(key) is None for key in ("name", "stage", "owner_id", "opted_out", "notes", "channel") if key in changes):
        raise DomainError("Required lead fields cannot be empty")
    for key,value in changes.items(): setattr(row,key,value.strip().lower() if key=="email" and value else value)
    if row.stage=="contacted" and not row.first_response_at: row.first_response_at=datetime.now(UTC)
    if row.stage=="qualified" and not row.qualified_at: row.qualified_at=datetime.now(UTC)
    if row.opted_out:
        for f in db.scalars(select(LeadFollowup).where(LeadFollowup.lead_id==row.id,LeadFollowup.status=="pending")): f.status="cancelled"
    event(db,row,"updated",user,{k:str(v) for k,v in changes.items()})
    audit.record(db,actor_id=user.id,action="lead.updated",entity_type="lead",entity_id=row.id,meta={"name":row.name})
    db.commit(); return out(db,row,True)

def followup(db,user,identity,body):
    row=owned(db,user,identity,True)
    if row.opted_out: raise Conflict("This lead opted out. Further follow-ups are blocked.")
    item=LeadFollowup(lead_id=row.id,due_at=body.due_at,note=body.note)
    db.add(item); event(db,row,"followup_scheduled",user,{"due_at":body.due_at.isoformat(),"note":body.note}); db.commit(); return out(db,row,True)

def followup_queue(db,user):
    """Everything still to do across the leads this person may see, the most overdue first."""
    rows=db.execute(select(LeadFollowup,Lead).join(Lead,Lead.id==LeadFollowup.lead_id).where(LeadFollowup.status=="pending",Lead.opted_out.is_(False),Lead.id.in_(query(db,user).with_only_columns(Lead.id))).order_by(LeadFollowup.due_at))
    return [{"id":str(item.id),"lead_id":str(lead.id),"lead":lead.name,"owner_id":str(lead.owner_id),"note":item.note,"due_at":item.due_at} for item,lead in rows]

def duplicates(db,user,identity):
    """Leads that share an email, a phone number, or the same name at the same company."""
    row=owned(db,user,identity)
    digits=lambda value:"".join(c for c in value or "" if c.isdigit())
    same=lambda value:(value or "").strip().lower()
    phone=digits(row.phone)
    def matches(other):
        return bool((row.email and same(other.email)==same(row.email)) or (len(phone)>=7 and digits(other.phone)==phone)
                    or (row.company and same(other.company)==same(row.company) and same(other.name)==same(row.name)))
    return [out(db,other) for other in db.scalars(query(db,user).where(Lead.id!=row.id)) if matches(other)]

def finish_followup(db,user,identity,followup_id):
    row=owned(db,user,identity,True); item=db.get(LeadFollowup,followup_id)
    if not item or item.lead_id != row.id: raise NotFound("Follow-up not found")
    if row.opted_out: raise Conflict("This lead opted out.")
    if item.status=="pending": item.status="done"; item.completed_at=datetime.now(UTC); event(db,row,"followup_done",user,{"note":item.note})
    db.commit(); return out(db,row,True)

def merge(db,user,source_id,target_id):
    if source_id==target_id: raise DomainError("Choose two different leads")
    source,target=owned(db,user,source_id,True),owned(db,user,target_id,True)
    if source.client_id and target.client_id and source.client_id!=target.client_id: raise Conflict("These leads belong to different client accounts.")
    for model in (Order,LeadEvent,LeadFollowup,LeadIntakeToken):
        for item in db.scalars(select(model).where(model.lead_id==source.id)): item.lead_id=target.id
    target.client_id=target.client_id or source.client_id
    target.opted_out=target.opted_out or source.opted_out
    if source.first_payment_at and (not target.first_payment_at or source.first_payment_at<target.first_payment_at): target.first_payment_at=source.first_payment_at
    if target.first_payment_at: target.stage="won"
    if target.opted_out:
        for f in db.scalars(select(LeadFollowup).where(LeadFollowup.lead_id==target.id,LeadFollowup.status=="pending")): f.status="cancelled"
    source.merged_into_id=target.id
    event(db,target,"merged",user,{"source":str(source.id),"name":source.name})
    audit.record(db,actor_id=user.id,action="lead.merged",entity_type="lead",entity_id=target.id,meta={"source":str(source.id),"name":target.name})
    db.commit(); return out(db,target,True)

def token(db,user,identity):
    row=owned(db,user,identity,True)
    if row.opted_out: raise Conflict("This lead opted out.")
    value=secrets.token_urlsafe(32)
    db.add(LeadIntakeToken(lead_id=row.id,token_hash=hashlib.sha256(value.encode()).hexdigest(),expires_at=datetime.now(UTC)+timedelta(days=90)))
    event(db,row,"intake_link_issued",user); db.commit()
    return {"url":f"{get_settings().app_base_url.rstrip('/')}/login?intake={value}"}


def validate_registration_token(db,value):
    row=db.scalar(select(LeadIntakeToken).where(LeadIntakeToken.token_hash==hashlib.sha256(value.encode()).hexdigest()).with_for_update())
    expires=row.expires_at.replace(tzinfo=UTC) if row and row.expires_at.tzinfo is None else row.expires_at if row else None
    if not row or row.revoked or expires<=datetime.now(UTC):raise Conflict("This intake link expired. Request a new link.")
    lead=db.get(Lead,row.lead_id)
    if row.client_id or lead.client_id:raise Conflict("Sign in with the account already linked to this intake invitation")
    if lead.opted_out:raise Conflict("This intake link is no longer active")

def attach(db,user,value,order=None):
    row=db.scalar(select(LeadIntakeToken).where(LeadIntakeToken.token_hash==hashlib.sha256(value.encode()).hexdigest()).with_for_update())
    expires=row.expires_at.replace(tzinfo=UTC) if row and row.expires_at.tzinfo is None else row.expires_at if row else None
    if not row or row.revoked or expires<=datetime.now(UTC): raise Conflict("This intake link expired. Request a new link.",code="INTAKE_LINK_EXPIRED")
    lead=db.get(Lead,row.lead_id)
    if lead.opted_out: raise Conflict("This intake link is no longer active.")
    if row.client_id and row.client_id!=user.id or lead.client_id and lead.client_id!=user.id: raise Conflict("This intake link belongs to another account.")
    row.client_id=lead.client_id=user.id
    if order:
        order.lead_id=lead.id; sync_order(db,order,"order_received",f"order:{order.id}")

def sync_order(db,order,status,key):
    if not order.lead_id: return
    row=db.scalar(select(Lead).where(Lead.id==order.lead_id).with_for_update())
    if not row or db.scalar(select(LeadEvent.id).where(LeadEvent.event_key==key)): return
    row.commercial_status=status
    if status in {"deposit_paid","paid"}:
        if not row.first_payment_at: row.first_payment_at=datetime.now(UTC)
        row.stage="won"
    elif status=="quotation" and row.stage!="won": row.stage="quoted"
    event(db,row,"order_status",detail={"order_id":str(order.id),"status":status},key=key)

def enquiry(db,user,identity):
    item=db.get(ContactMessage,identity)
    if not item: raise NotFound("Enquiry not found")
    existing=db.scalar(select(LeadEvent).where(LeadEvent.event_key==f"enquiry:{identity}"))
    if existing: return out(db,owned(db,user,existing.lead_id),True)
    row=Lead(name=item.name,email=item.email.strip().lower(),notes=item.message,owner_id=user.id,channel="website")
    db.add(row); db.flush(); event(db,row,"enquiry_received",user,key=f"enquiry:{identity}"); db.commit(); return out(db,row,True)
