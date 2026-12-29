"""Explainable ranking; warnings need a recorded reason, eligibility gates cannot be bypassed."""
from sqlalchemy import func, select

from app import audit
from app.core.errors import Conflict
from app.models import Assignment, OrderIntake
from app.models.enums import AssignmentStatus

LEVELS={'provisional':0,'developing':1,'qualified':2,'advanced':3,'specialist':4,'standard':2,'preferred':3}
def rank(db,worker,order):
    active=db.scalar(select(func.count()).select_from(Assignment).where(Assignment.worker_id==worker.id,Assignment.status.in_([AssignmentStatus.IN_PROGRESS,AssignmentStatus.RETURNED,AssignmentStatus.OFFERED]))) or 0
    level=(worker.worker_profile.quality_tier_override if worker.worker_profile else None) or 'provisional'
    strength=LEVELS.get(level,0)
    intake=db.scalar(select(OrderIntake).where(OrderIntake.order_id==order.id));d=intake.details if intake else {}
    difficulty=sum([d.get('audio_quality')=='poor',bool(d.get('heavy_accents')),int(d.get('speakers') or 1)>3,order.case_type.value in {'juvenile','criminal_appeal'}])
    warnings=[]
    if active>=3:warnings.append('Three or more active tasks')
    if difficulty>=2 and strength<2:warnings.append('Complex recording needs an experienced expert')
    return {'workload':active,'skill_level':level,'difficulty':difficulty,'rank_score':strength*10-active*4-difficulty*max(0,2-strength),'warnings':warnings}

def require_reason(db,admin,worker,order,reason):
    details=rank(db,worker,order)
    if details['warnings']:
        if not reason or len(reason.strip())<10:raise Conflict('Record an assignment reason for these warnings: '+ '; '.join(details['warnings']),code='ASSIGNMENT_REASON_REQUIRED')
        audit.record(db,actor_id=admin.id,action='routing.warning_overridden',entity_type='order',entity_id=order.id,meta={'worker_name':worker.full_name,'warnings':details['warnings'],'reason':reason})
