"""Launch configuration checks and preview-first retention controls."""
import uuid
from typing import Literal

from fastapi import APIRouter
from pydantic import BaseModel, Field, model_validator
from sqlalchemy import select

from app import audit
from app.api.v1.social import serial
from app.core.config import get_settings
from app.core.errors import Conflict, NotFound
from app.models import AuditArchive, LegalHold, OperationalSetting, Order, RetentionRule, RetentionRun, User
from app.security.rbac import CurrentAdmin, CurrentSuperAdmin, DbSession, require_permission
from app.services import retention

router=APIRouter(prefix='/admin/launch',tags=['launch controls'])

@router.get('',dependencies=[require_permission('settings.view')])
def checks(_:CurrentAdmin,db:DbSession):
    s=get_settings()
    archive=db.scalar(select(AuditArchive).order_by(AuditArchive.created_at.desc()).limit(1))
    return {'monitoring_configured':bool(s.sentry_dsn),'backup_configured':bool(s.backup_repository),'audit_archive_configured':bool(s.audit_archive_bucket and s.audit_archive_retention_days>0),'last_audit_archive':serial(archive) if archive else None,'deletion_enabled':retention.enabled(db),'terms_configured':bool(__import__('app.services.order_controls',fromlist=['active_terms']).active_terms(db)), 'production':s.environment=='production'}

@router.get('/retention',dependencies=[require_permission('settings.view')])
def policies(_:CurrentAdmin,db:DbSession):
    last=db.scalar(select(RetentionRun).order_by(RetentionRun.created_at.desc()).limit(1))
    return {'rules':[serial(r) for r in db.scalars(select(RetentionRule))],'holds':[serial(h) for h in db.scalars(select(LegalHold))],'last_run':serial(last) if last else None,'deletion_enabled':retention.enabled(db)}

class RuleIn(BaseModel):
    data_type:Literal['recording','transcript']
    days:int=Field(ge=1,le=36500)
    client_id:uuid.UUID|None=None

@router.post('/retention/rules')
def rule(body:RuleIn,admin:CurrentSuperAdmin,db:DbSession):
    if body.client_id and db.get(User,body.client_id) is None:raise NotFound('Client not found')
    row=RetentionRule(**body.model_dump(),created_by=admin.id);db.add(row);db.flush()
    toggle=db.get(OperationalSetting,retention.ENABLED)
    if toggle:toggle.value=False
    audit.record(db,actor_id=admin.id,action='retention.rule_created',entity_type='retention_rule',entity_id=row.id,meta={'data_type':row.data_type,'days':row.days})
    db.commit();return serial(row)

@router.delete('/retention/rules/{identity}',status_code=204)
def remove_rule(identity:uuid.UUID,admin:CurrentSuperAdmin,db:DbSession):
    row=db.get(RetentionRule,identity)
    if row is None:raise NotFound('Retention rule not found')
    audit.record(db,actor_id=admin.id,action='retention.rule_removed',entity_type='retention_rule',entity_id=row.id,meta={'data_type':row.data_type,'days':row.days})
    db.delete(row);db.commit()

class HoldIn(BaseModel):
    order_id:uuid.UUID|None=None
    client_id:uuid.UUID|None=None
    reason:str=Field(min_length=10,max_length=5000)
    @model_validator(mode='after')
    def target(self):
        if bool(self.order_id)==bool(self.client_id):raise ValueError('Choose one order or one client')
        return self

@router.post('/retention/holds')
def hold(body:HoldIn,admin:CurrentSuperAdmin,db:DbSession):
    target=db.get(Order,body.order_id) if body.order_id else None
    if body.order_id and target is None:raise NotFound('Order not found')
    client_id=body.client_id or target.client_id
    db.scalar(select(User).where(User.id==client_id).with_for_update())
    if target:db.scalar(select(Order).where(Order.id==target.id).with_for_update())
    if body.client_id and db.get(User,body.client_id) is None:raise NotFound('Client not found')
    row=LegalHold(**body.model_dump(),created_by=admin.id);db.add(row);db.flush()
    audit.record(db,actor_id=admin.id,action='retention.hold_created',entity_type='legal_hold',entity_id=row.id)
    db.commit();return serial(row)

class ReleaseHoldIn(BaseModel):
    reason:str=Field(min_length=10,max_length=5000)

@router.post('/retention/holds/{identity}/release')
def release_hold(identity:uuid.UUID,body:ReleaseHoldIn,admin:CurrentSuperAdmin,db:DbSession):
    row=db.get(LegalHold,identity)
    if row is None:raise NotFound('Legal hold not found')
    row.active=False;audit.record(db,actor_id=admin.id,action='retention.hold_released',entity_type='legal_hold',entity_id=row.id,meta={'reason':body.reason})
    db.commit();return serial(row)

@router.post('/retention/preview')
def preview(_:CurrentSuperAdmin,db:DbSession):return serial(retention.preview(db))

class ToggleIn(BaseModel):
    enabled:bool
    confirmation:str=Field(default='',max_length=100)

@router.put('/retention/deletion')
def toggle(body:ToggleIn,admin:CurrentSuperAdmin,db:DbSession):
    if body.enabled:
        if body.confirmation!='ENABLE APPROVED RETENTION POLICY':raise Conflict('Explicit policy confirmation is required')
        if not db.scalar(select(RetentionRule.id).where(RetentionRule.enabled.is_(True))):raise Conflict('Add approved retention rules first')
    row=db.get(OperationalSetting,retention.ENABLED)
    if row is None:row=OperationalSetting(key=retention.ENABLED,value=body.enabled,updated_by=admin.id);db.add(row)
    else:row.value=body.enabled;row.updated_by=admin.id
    audit.record(db,actor_id=admin.id,action='retention.deletion_changed',entity_type='operational_setting',entity_id=retention.ENABLED,meta={'enabled':body.enabled})
    db.commit();return {'enabled':body.enabled}


@router.get('/retention/targets')
def retention_targets(_: CurrentSuperAdmin, db: DbSession):
    from app.models.enums import UserRole
    return {"orders":[{"id":str(o.id),"name":o.matter_name or "Untitled order"} for o in db.scalars(select(Order).order_by(Order.created_at.desc()).limit(500))],
            "clients":[{"id":str(u.id),"name":u.full_name} for u in db.scalars(select(User).where(User.role==UserRole.CLIENT).order_by(User.full_name))]}
