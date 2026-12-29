"""Deduplicated operational reminders with no case content in email."""
from collections import Counter
from datetime import UTC, datetime, timedelta

from sqlalchemy import select

from app.models import Assignment, CertifierCredential, LeadFollowup, OrderControl, QaReview, User
from app.models.enums import AssignmentStatus
from app.services import notify


def aware(dt):return dt.replace(tzinfo=UTC) if dt.tzinfo is None else dt
def alert(db,key,detail,href='/admin/issues',users=None):
    notify.send(db,users if users is not None else notify.admins(db,'operational_alert'),'operational_alert',detail=detail,href=href,dedupe=key)

def run(db,now=None):
    now=now or datetime.now(UTC);day=now.date().isoformat();count=0
    def send(key,text,href):
        nonlocal count
        alert(db,f'{key}:{day}',text,href);count+=1
    for task in db.scalars(select(Assignment).where(Assignment.status==AssignmentStatus.SUBMITTED_QA)):
        if aware(task.submitted_at or task.updated_at or task.created_at)<now-timedelta(hours=24):send(f'qa-aged:{task.id}','A submitted task has waited more than 24 hours for review.',f'/admin/tasks/{task.id}')
    repeats=Counter()
    for review in db.scalars(select(QaReview).where(QaReview.created_at>=now-timedelta(days=30))):
        for kind,n in (review.error_categories or {}).items():repeats[(review.assignment.worker_id,kind)]+=n
    for (worker,kind),n in repeats.items():
        if worker and n>=3:send(f'repeated:{worker}:{kind}','An expert has repeated review errors to address.',f'/admin/workers/{worker}')
    for row in db.scalars(select(OrderControl).where(OrderControl.final_page_count>OrderControl.page_cap)):
        from app.models import Order
        from app.services.order_controls import page_blocker
        if page_blocker(db,db.get(Order,row.order_id)):send(f'page-cap:{row.order_id}','An order has an unresolved page overrun.',f'/admin/orders/{row.order_id}')
    for followup in db.scalars(select(LeadFollowup).where(LeadFollowup.status=='pending',LeadFollowup.due_at<now)):
        from app.models import Lead
        lead=db.get(Lead,followup.lead_id)
        if lead and not lead.opted_out:
            alert(db,f'followup:{followup.id}:{day}','A lead follow-up is overdue.','/admin/leads',users=[db.get(User,lead.owner_id)]);count+=1
    for credential in db.scalars(select(CertifierCredential).where(CertifierCredential.verified.is_(True),CertifierCredential.expires_on<=now.date()+timedelta(days=30))):
        send(f'credential:{credential.id}','A certification credential is expiring or expired.','/admin/production-settings')
    return count


def access_refusal(db,user):
    """Alert after repeated case-access refusals, without storing case payloads."""
    from app import audit
    from app.models import AuditLog
    now=datetime.now(UTC)
    audit.record(db,actor_id=user.id,action="security.case_access_refused",entity_type="user",entity_id=user.id,meta={"name":user.full_name})
    db.flush()
    rows=list(db.scalars(select(AuditLog.id).where(AuditLog.actor_id==user.id,AuditLog.action=="security.case_access_refused",AuditLog.created_at>=now-timedelta(minutes=15))))
    if len(rows)>=3:
        alert(db,f"access-refusals:{user.id}:{now:%Y-%m-%d-%H}",f"{user.full_name} has repeated private-file access refusals.","/admin/settings?tab=audit")
    db.commit()
