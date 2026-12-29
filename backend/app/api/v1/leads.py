"""Owned commercial leads; case content is never included."""
import uuid
from typing import Literal

from fastapi import APIRouter
from pydantic import AwareDatetime, BaseModel, Field
from sqlalchemy import func

from app.models import Lead
from app.security.rbac import CurrentAdmin, DbSession, require_permission
from app.services import leads

router = APIRouter(prefix="/admin/leads", tags=["leads"])
Stage = Literal["spotted", "contacted", "qualified", "quoted", "won", "nurture", "lost"]

class LeadIn(BaseModel):
    name: str = Field(min_length=1, max_length=200)
    email: str | None = Field(default=None, max_length=254)
    company: str | None = Field(default=None, max_length=200)
    phone: str | None = Field(default=None, max_length=50)
    channel: str = Field(default="direct", min_length=1, max_length=80)
    campaign: str | None = Field(default=None, max_length=100)
    notes: str = Field(default="", max_length=10000)
    owner_id: uuid.UUID | None = None

class LeadPatch(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=200)
    email: str | None = Field(default=None, max_length=254)
    company: str | None = Field(default=None, max_length=200)
    phone: str | None = Field(default=None, max_length=50)
    channel: str | None = Field(default=None, min_length=1, max_length=80)
    campaign: str | None = Field(default=None, max_length=100)
    notes: str | None = Field(default=None, max_length=10000)
    stage: Stage | None = None
    opted_out: bool | None = None
    owner_id: uuid.UUID | None = None

class FollowupIn(BaseModel):
    due_at: AwareDatetime
    note: str = Field(min_length=1, max_length=2000)

class MergeIn(BaseModel):
    target_id: uuid.UUID

@router.get("", dependencies=[require_permission("leads.view")])
def listing(user: CurrentAdmin, db: DbSession, q: str = "", stage: Stage | None = None):
    stmt = leads.query(db, user)
    if q: stmt = stmt.where(func.lower(Lead.name + " " + func.coalesce(Lead.email, "")).contains(q.lower()))
    if stage: stmt = stmt.where(Lead.stage == stage)
    return [leads.out(db, row) for row in db.scalars(stmt.order_by(Lead.created_at.desc()).limit(500))]

@router.post("", dependencies=[require_permission("leads.edit")])
def create(body: LeadIn, user: CurrentAdmin, db: DbSession):
    return leads.create(db, user, body)

@router.post("/from-enquiry/{identity}", dependencies=[require_permission("leads.edit"), require_permission("enquiries.view")])
def enquiry(identity: uuid.UUID, user: CurrentAdmin, db: DbSession):
    return leads.enquiry(db, user, identity)

@router.get("/followups", dependencies=[require_permission("leads.view")])
def followups(user: CurrentAdmin, db: DbSession):
    return leads.followup_queue(db, user)

@router.get("/{identity}", dependencies=[require_permission("leads.view")])
def detail(identity: uuid.UUID, user: CurrentAdmin, db: DbSession):
    return leads.out(db, leads.owned(db, user, identity), True)

@router.get("/{identity}/duplicates", dependencies=[require_permission("leads.view")])
def duplicates(identity: uuid.UUID, user: CurrentAdmin, db: DbSession):
    return leads.duplicates(db, user, identity)

@router.patch("/{identity}", dependencies=[require_permission("leads.edit")])
def patch(identity: uuid.UUID, body: LeadPatch, user: CurrentAdmin, db: DbSession):
    return leads.update(db,user,identity,body)

@router.post("/{identity}/followups", dependencies=[require_permission("leads.edit")])
def followup(identity: uuid.UUID, body: FollowupIn, user: CurrentAdmin, db: DbSession):
    return leads.followup(db,user,identity,body)

@router.post("/{identity}/followups/{followup_id}/done", dependencies=[require_permission("leads.edit")])
def done(identity: uuid.UUID, followup_id: uuid.UUID, user: CurrentAdmin, db: DbSession):
    return leads.finish_followup(db,user,identity,followup_id)

@router.post("/{identity}/merge", dependencies=[require_permission("leads.manage")])
def merge(identity: uuid.UUID, body: MergeIn, user: CurrentAdmin, db: DbSession):
    return leads.merge(db,user,identity,body.target_id)

@router.post("/{identity}/intake-link", dependencies=[require_permission("leads.edit")])
def link(identity: uuid.UUID, user: CurrentAdmin, db: DbSession):
    return leads.token(db,user,identity)
