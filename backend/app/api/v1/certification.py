"""Credential verification, approved wording and expert signing."""
import uuid
from datetime import date
from typing import Literal

from fastapi import APIRouter
from pydantic import BaseModel, Field
from sqlalchemy import select

from app import audit
from app.api.v1.social import serial
from app.models import CertificateWording, CertifierCredential
from app.security.rbac import CurrentAdmin, CurrentSuperAdmin, CurrentWorker, DbSession, require_permission
from app.services import certification

router=APIRouter(tags=["certification"])
Kind=Literal["texas_csr","court_approved","federal"]
class CredentialIn(BaseModel):
    worker_id:uuid.UUID
    kind:Kind
    number:str=Field(min_length=1,max_length=120)
    evidence:str=Field(min_length=10,max_length=10000)
    expires_on:date=Field(ge=date(2020,1,1))
    verified:bool=True
class WordingIn(BaseModel):
    kind:Kind
    wording:str=Field(min_length=20,max_length=20000)
class SignIn(BaseModel):
    credential_id:uuid.UUID
    signature:str=Field(min_length=3,max_length=200)

@router.get("/admin/certification",dependencies=[require_permission("workers.view")])
def list_controls(_:CurrentAdmin,db:DbSession):
    return {"credentials":[serial(c) for c in db.scalars(select(CertifierCredential))],"wordings":[serial(w) for w in db.scalars(select(CertificateWording).order_by(CertificateWording.created_at.desc()))]}

@router.post("/admin/certification/credentials",dependencies=[require_permission("workers.edit")])
def credential(body:CredentialIn,admin:CurrentAdmin,db:DbSession):
    from app.core.errors import NotFound
    from app.models import User
    if db.get(User,body.worker_id) is None:raise NotFound("Expert not found")
    row=CertifierCredential(**body.model_dump(),verified_by=admin.id);db.add(row);db.flush()
    audit.record(db,actor_id=admin.id,action="credential.verified",entity_type="credential",entity_id=row.id,meta={"worker_id":str(body.worker_id),"kind":row.kind})
    db.commit();return serial(row)

@router.post("/admin/certification/credentials/{identity}/revoke",dependencies=[require_permission("workers.edit")])
def revoke(identity:uuid.UUID,admin:CurrentAdmin,db:DbSession):
    """Certificates signed with it stop counting, so nothing new can be released on them."""
    from app.core.errors import NotFound
    row=db.get(CertifierCredential,identity)
    if row is None:raise NotFound("Credential not found")
    if row.verified:
        row.verified=False
        audit.record(db,actor_id=admin.id,action="credential.revoked",entity_type="credential",entity_id=row.id,meta={"worker_id":str(row.worker_id),"kind":row.kind})
    db.commit();return serial(row)

@router.post("/admin/certification/wording")
def wording(body:WordingIn,admin:CurrentSuperAdmin,db:DbSession):
    row=CertificateWording(**body.model_dump(),approved_by=admin.id);db.add(row);db.flush()
    audit.record(db,actor_id=admin.id,action="certificate_wording.approved",entity_type="wording",entity_id=row.id,meta={"kind":row.kind})
    db.commit();return serial(row)

@router.get("/worker/certification/credentials")
def own(expert:CurrentWorker,db:DbSession):
    return [serial(c) for c in certification.credentials(db,expert.id)]

@router.post("/worker/assignments/{identity}/certify")
def sign(identity:uuid.UUID,body:SignIn,expert:CurrentWorker,db:DbSession):
    return serial(certification.sign(db,expert,identity,body))
