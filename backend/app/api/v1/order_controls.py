"""Admin-reviewed production settings and client page approvals."""
import uuid
from datetime import UTC, datetime
from decimal import Decimal
from typing import Literal

from fastapi import APIRouter
from pydantic import BaseModel, Field, model_validator
from sqlalchemy import select

from app import audit
from app.core.errors import Conflict, NotFound
from app.models import ProcessingTerms
from app.security.rbac import CurrentAdmin, CurrentSuperAdmin, CurrentUser, DbSession, require_permission
from app.services import delivery, intake
from app.services import order_controls as controls

router=APIRouter(tags=["order controls"])

class DetailsIn(BaseModel):
    estimated_pages: int | None = Field(default=None, ge=1, le=100000)
    court:str=Field(default="",max_length=200)
    cause_number:str=Field(default="",max_length=100)
    county:str=Field(default="",max_length=100)
    speakers:int=Field(default=1,ge=1,le=100)
    speaker_names:str=Field(default="",max_length=4000)
    audio_quality:Literal["good","poor"]="good"
    heavy_accents:bool=False
    language:str=Field(default="English",min_length=1,max_length=100)
    filed_public:bool=False
    timestamp_mode:Literal["off","periodic","speaker_change"]="off"
    timestamp_interval_seconds:int=Field(default=60,ge=1,le=3600)
    exhibit_handling:str=Field(default="",max_length=2000)
    multi_volume:str=Field(default="",max_length=2000)
    glossary:list[dict[str,str]]=Field(default_factory=list,max_length=500)
    allowed_countries:list[str]=Field(default_factory=list,max_length=100)
    excluded_experts:list[uuid.UUID]=Field(default_factory=list,max_length=500)
    redacted_copy_required:bool=False
    redaction_categories:list[str]=Field(default_factory=list,max_length=40)
    certification_required:bool=False
    @model_validator(mode="after")
    def valid(self):
        if any(not g.get("term","").strip() for g in self.glossary):raise ValueError("Each glossary entry needs a term")
        from app.models.enums import SensitiveTagType
        if set(self.redaction_categories)-{v.value for v in SensitiveTagType}:raise ValueError("Choose valid redaction categories")
        if any(not c.strip() or len(c)>64 for c in self.allowed_countries):raise ValueError("Choose valid countries")
        return self

class CapIn(BaseModel):
    page_cap:int|None=Field(default=None,ge=1,le=100000)
    extra_page_rate:Decimal|None=Field(default=None,gt=0,le=10000,decimal_places=2)
    @model_validator(mode="after")
    def pair(self):
        if (self.page_cap is None)!=(self.extra_page_rate is None):raise ValueError("Set both the cap and extra-page rate")
        return self

class PagesIn(BaseModel):
    pages:int=Field(ge=1,le=100000)

class TermsIn(BaseModel):
    version:str=Field(min_length=1,max_length=40)
    wording:str=Field(min_length=20,max_length=30000)
    countries:list[str]=Field(min_length=1,max_length=100)

@router.get("/public/processing-terms")
def terms(db:DbSession):
    row=controls.active_terms(db)
    return {"version":row.version,"wording":row.wording,"countries":row.countries} if row else {"version":None,"wording":None,"countries":[]}

@router.post("/admin/processing-terms")
def save_terms(body:TermsIn,admin:CurrentSuperAdmin,db:DbSession):
    if db.scalar(select(ProcessingTerms.id).where(ProcessingTerms.version==body.version)):raise Conflict("Use a new version for revised terms")
    for old in db.scalars(select(ProcessingTerms).where(ProcessingTerms.active.is_(True))):old.active=False
    row=ProcessingTerms(**body.model_dump(),active=True,approved_by=admin.id);db.add(row);db.flush()
    audit.record(db,actor_id=admin.id,action="processing_terms.approved",entity_type="processing_terms",entity_id=row.id,meta={"version":row.version})
    db.commit();return terms(db)

@router.get("/admin/orders/{order_id}/production-controls",dependencies=[require_permission("orders.edit")])
def read(order_id:uuid.UUID,admin:CurrentAdmin,db:DbSession):
    return controls.output(db,intake.owned_order(db,admin,order_id))

@router.put("/admin/orders/{order_id}/production-controls",dependencies=[require_permission("orders.edit")])
def save(order_id:uuid.UUID,body:DetailsIn,admin:CurrentAdmin,db:DbSession):
    return controls.save_details(db,admin,intake.owned_order(db,admin,order_id,lock=True),body)

@router.put("/admin/orders/{order_id}/page-cap",dependencies=[require_permission("orders.quote")])
def cap(order_id:uuid.UUID,body:CapIn,admin:CurrentAdmin,db:DbSession):
    return controls.set_cap(db,admin,intake.owned_order(db,admin,order_id,lock=True),body)

@router.put("/admin/orders/{order_id}/page-count",dependencies=[require_permission("orders.send")])
def pages(order_id:uuid.UUID,body:PagesIn,admin:CurrentAdmin,db:DbSession):
    return controls.record_pages(db,admin,intake.owned_order(db,admin,order_id,lock=True),body.pages)

@router.get("/client/orders/{order_id}/page-charges")
def charges(order_id:uuid.UUID,user:CurrentUser,db:DbSession):
    return controls.page_charges(db,intake.owned_order(db,user,order_id))

@router.post("/client/orders/{order_id}/page-charges/{identity}/approve")
def approve_extra(order_id:uuid.UUID,identity:uuid.UUID,user:CurrentUser,db:DbSession):
    order=intake.owned_order(db,user,order_id,lock=True)
    if order.client_id!=user.id:raise NotFound("Order not found")
    return controls.approve_extra(db,user,order,identity)

@router.post("/client/orders/{order_id}/page-charges/{identity}/checkout")
def extra_checkout(order_id:uuid.UUID,identity:uuid.UUID,user:CurrentUser,db:DbSession):
    from app.payments.extra_pages import checkout
    order=intake.owned_order(db,user,order_id,lock=True)
    if order.client_id!=user.id:raise NotFound("Order not found")
    return checkout(db,user,order,identity)

class ResponseIn(BaseModel):
    response:Literal["accepted","disputed"]
    reason:str=Field(default="",max_length=5000)

@router.get("/client/orders/{order_id}/delivery-response")
def delivery_response(order_id:uuid.UUID,user:CurrentUser,db:DbSession):
    row=controls.control(db,intake.owned_order(db,user,order_id))
    return {"response":row.delivery_response if row else None}

@router.post("/client/orders/{order_id}/delivery-response")
def respond(order_id:uuid.UUID,body:ResponseIn,user:CurrentUser,db:DbSession):
    from app.services import stages
    order=intake.owned_order(db,user,order_id,lock=True)
    if order.client_id!=user.id:raise NotFound("Order not found")
    if not stages.client_can_open(db,order):raise Conflict("Open the released transcript before responding")
    row=controls.control(db,order,True)
    if row.delivery_response==body.response:return {"response":row.delivery_response}
    if body.response=="disputed":
        if len(body.reason.strip())<10:raise Conflict("Describe the correction needed")
        delivery.request_revision(db,user,order,body.reason)
    row.delivery_response=body.response;row.responded_at=datetime.now(UTC)
    audit.record(db,actor_id=user.id,action="delivery."+body.response,entity_type="order",entity_id=order.id)
    db.commit();return {"response":row.delivery_response}
