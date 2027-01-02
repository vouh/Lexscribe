"""Role-scoped overview activity and outstanding work. No mutations or emails."""
from fastapi import APIRouter
from sqlalchemy import select

from app.models import Assignment, ContactMessage, Notification, Order
from app.models.enums import AssignmentStatus, OrderStatus
from app.security.rbac import CurrentAdmin, CurrentWorker, DbSession, require_permission
from app.services import access, eligibility

router=APIRouter(tags=["overview feed"])

def item(identity,title,detail,at,href,kind="task"):
    return {"id":str(identity),"title":title,"detail":detail,"at":at,"href":href,"kind":kind}

def feed(db,user,admin):
    area="admin" if admin else "worker"
    notifications=db.scalars(select(Notification).where(Notification.user_id==user.id,Notification.deleted_at.is_(None)).order_by(Notification.created_at.desc()).limit(6))
    activity=[item(n.id,n.title,n.body,n.created_at,n.href or f"/{area}/notifications","message") for n in notifications if not n.href or n.href.startswith(f"/{area}/")]
    actions=[]
    if admin:
        if access.can(db,user,"orders.view"):
            for o in db.scalars(select(Order).order_by(Order.created_at.desc()).limit(6)):
                activity.append(item(f"order-{o.id}",o.matter_name or "New order", "Order received",o.created_at,f"/admin/orders/{o.id}","order"))
        if access.can(db,user,"orders.edit"):
            for o in db.scalars(select(Order).where(Order.status.in_([OrderStatus.ORDER_RECEIVED,OrderStatus.INTAKE_REVIEW])).order_by(Order.created_at).limit(5)):
                actions.append(item(f"review-{o.id}",f"Review {o.matter_name or 'order'}","Intake review",o.created_at,f"/admin/orders/{o.id}","order"))
        if access.can(db,user,"qa.view") and access.can(db,user,"orders.files"):
            for a in db.scalars(select(Assignment).where(Assignment.status==AssignmentStatus.SUBMITTED_QA).order_by(Assignment.submitted_at).limit(5)):
                actions.append(item(a.id,f"Review {a.order.matter_name or 'transcript'}","Awaiting quality review",a.submitted_at,f"/admin/qa/{a.id}"))
        if access.can(db,user,"enquiries.view"):
            for e in db.scalars(select(ContactMessage).where(ContactMessage.status=="new").order_by(ContactMessage.created_at).limit(5)):
                actions.append(item(e.id,f"Reply to {e.name}",e.topic,e.created_at,"/admin/contact-messages","message"))
    else:
        for reason in eligibility.compulsory_blockers(db,user)[:2]:
            actions.append(item("assessment", "Complete required assessment",reason,None,"/worker/assessments","assessment"))
        jobs=db.scalars(select(Assignment).where(Assignment.worker_id==user.id,Assignment.published.is_(True)).order_by(Assignment.updated_at.desc(),Assignment.created_at.desc()).limit(20))
        for a in jobs:
            name=a.order.matter_name or "Task"
            activity.append(item(a.id,name,a.status.value.replace("_"," ").capitalize(),a.updated_at or a.created_at,f"/worker/tasks/{a.id}"))
            if a.status in {AssignmentStatus.OFFERED,AssignmentStatus.RETURNED,AssignmentStatus.IN_PROGRESS}:
                label={AssignmentStatus.OFFERED:"Start",AssignmentStatus.RETURNED:"Update",AssignmentStatus.IN_PROGRESS:"Continue"}[a.status]
                actions.append(item(a.id,f"{label} {name}","Changes requested" if a.status==AssignmentStatus.RETURNED else "Assigned to you",a.due_at,f"/worker/tasks/{a.id}"))
    activity.sort(key=lambda row:row["at"].isoformat() if row["at"] else "",reverse=True)
    return {"activity":activity[:6],"actions":actions[:8]}

@router.get('/admin/overview/feed', dependencies=[require_permission("dashboard.view")])
def admin_feed(user:CurrentAdmin,db:DbSession):
    return feed(db,user,True)

@router.get('/worker/overview/feed')
def expert_feed(user:CurrentWorker,db:DbSession):
    return feed(db,user,False)
