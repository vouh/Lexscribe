"""Reviewed intake, page-cap approval and client processing agreements."""
from datetime import UTC, datetime, timedelta
from decimal import Decimal

from sqlalchemy import select

from app import audit
from app.core.errors import Conflict, NotFound
from app.models import GlossaryTerm, OrderControl, OrderIntake, PageCharge, ProcessingTerms, Quote


def control(db,order,create=False):
    row=db.get(OrderControl,order.id)
    if row is None and create:
        row=OrderControl(order_id=order.id);db.add(row);db.flush()
    return row

def active_terms(db):
    return db.scalar(select(ProcessingTerms).where(ProcessingTerms.active.is_(True)).order_by(ProcessingTerms.created_at.desc()))

def accept_terms(db,order,version):
    terms=active_terms(db)
    if terms is None:return
    if version!=terms.version:raise Conflict("Review the current processing terms before placing your order.",code="TERMS_CHANGED")
    row=control(db,order,True)
    row.terms_snapshot={"version":terms.version,"wording":terms.wording,"countries":terms.countries,"accepted_at":datetime.now(UTC).isoformat(),"client_id":str(order.client_id)}
    row.allowed_countries=list(terms.countries)

def save_details(db,admin,order,body):
    row=control(db,order,True)
    intake=db.scalar(select(OrderIntake).where(OrderIntake.order_id==order.id))
    if intake is None:
        intake=OrderIntake(order_id=order.id,details={});db.add(intake)
    changes=body.model_dump(mode="json",exclude={"allowed_countries","excluded_experts","redaction_categories","redacted_copy_required","certification_required"})
    intake.details={**intake.details,**changes,"admin_confirmed":True}
    row.confirmed_at=datetime.now(UTC);row.confirmed_by=admin.id
    approved=set(row.terms_snapshot.get("countries",[]))
    if approved and not set(body.allowed_countries)<=approved:raise Conflict("Countries must be covered by the client's accepted terms")
    row.allowed_countries=body.allowed_countries;row.excluded_experts=[str(i) for i in body.excluded_experts]
    order.redacted_copy_required=body.redacted_copy_required
    order.redaction_categories=body.redaction_categories
    order.redaction_policy_approved=bool(body.redacted_copy_required and body.redaction_categories)
    if body.redacted_copy_required and not body.redaction_categories:raise Conflict("Approve at least one redaction category")
    from app.models.enums import TranscriptType
    if body.certification_required and order.transcript_type==TranscriptType.PLAIN_VERBATIM:raise Conflict("Plain verbatim cannot be certified")
    order.certification_required=body.certification_required
    order.timestamp_mode=body.timestamp_mode;order.timestamps_required=body.timestamp_mode!="off";order.timestamp_interval_seconds=body.timestamp_interval_seconds
    for term in list(db.scalars(select(GlossaryTerm).where(GlossaryTerm.order_id==order.id))):db.delete(term)
    db.flush()
    for item in body.glossary:db.add(GlossaryTerm(order_id=order.id,term=item["term"],expansion=item.get("expansion"),category=item.get("category")))
    audit.record(db,actor_id=admin.id,action="order.details_confirmed",entity_type="order",entity_id=order.id,meta={"matter_name":order.matter_name})
    db.commit();return output(db,order)

def output(db,order):
    row=control(db,order)
    intake=db.scalar(select(OrderIntake).where(OrderIntake.order_id==order.id))
    return {"details":intake.details if intake else {},"confirmed":bool(row and row.confirmed_at),"allowed_countries":row.allowed_countries if row else [],"excluded_experts":row.excluded_experts if row else [],"page_cap":row.page_cap if row else None,"extra_page_rate":str(row.extra_page_rate) if row and row.extra_page_rate is not None else None,"final_page_count":row.final_page_count if row else None,"redacted_copy_required":order.redacted_copy_required,"redaction_categories":order.redaction_categories or [],"certification_required":order.certification_required}

def set_cap(db,admin,order,body):
    row=control(db,order,True)
    existing=list(db.scalars(select(PageCharge).where(PageCharge.order_id==order.id)))
    if existing:raise Conflict("The extra-page invoice is already recorded. Resolve it before changing the cap.")
    from app.services.intake import latest_quote
    quote=db.get(Quote,order.accepted_quote_id) if order.accepted_quote_id else latest_quote(db,order.id)
    if quote is None:raise Conflict("Prepare the original invoice first")
    if quote.accepted_at or quote.payment_status!="unpaid":raise Conflict("Set the cap before the client accepts the quotation")
    row.page_cap=body.page_cap;row.extra_page_rate=body.extra_page_rate
    quote.breakdown={**quote.breakdown,"page_cap":body.page_cap,"extra_page_rate":str(body.extra_page_rate) if body.extra_page_rate is not None else None}
    audit.record(db,actor_id=admin.id,action="order.page_cap_set",entity_type="order",entity_id=order.id,meta={"page_cap":body.page_cap})
    db.commit();return output(db,order)

def record_pages(db,admin,order,count):
    row=control(db,order,True)
    existing=db.scalar(select(PageCharge).where(PageCharge.order_id==order.id))
    if existing and existing.page_count!=count:raise Conflict("An extra-page invoice already uses the recorded count")
    row.final_page_count=count
    if row.page_cap and count>row.page_cap and existing is None:
        from app.services.intake import latest_quote
        base=db.get(Quote,order.accepted_quote_id) if order.accepted_quote_id else latest_quote(db,order.id)
        if base is None:raise Conflict("Original invoice not found")
        amount=Decimal(count-row.page_cap)*row.extra_page_rate
        quote=Quote(order_id=order.id,amount=amount,currency=base.currency,payment_plan="full",expires_at=datetime.now(UTC)+timedelta(days=30),breakdown={"reviewed":True,"supplement":True,"reason":"Additional transcript pages","page_count":count,"page_cap":row.page_cap,"extra_page_rate":str(row.extra_page_rate)})
        db.add(quote);db.flush()
        db.add(PageCharge(order_id=order.id,quote_id=quote.id,page_count=count,page_cap=row.page_cap,extra_page_rate=row.extra_page_rate,amount=amount,currency=base.currency))
    audit.record(db,actor_id=admin.id,action="order.pages_recorded",entity_type="order",entity_id=order.id,meta={"pages":count})
    db.commit();return output(db,order)

def page_charges(db,order):
    return [{"id":str(c.id),"quote_id":str(q.id),"billing_code":q.billing_code,"pages":c.page_count,"cap":c.page_cap,"amount":str(c.amount),"currency":c.currency,"approved":c.approved_at is not None,"paid":q.payment_status=="paid"} for c,q in db.execute(select(PageCharge,Quote).join(Quote,Quote.id==PageCharge.quote_id).where(PageCharge.order_id==order.id))]

def page_blocker(db,order):
    row=control(db,order)
    if row and row.page_cap:
        if row.final_page_count is None:return "Record the final page count before release"
        if row.final_page_count>row.page_cap and not db.scalar(select(PageCharge.id).where(PageCharge.order_id==order.id)):return "Prepare the additional-page invoice before release"
    if any(not c["approved"] or not c["paid"] for c in page_charges(db,order)):return "Additional pages need client approval and payment before release"
    return None

def require_page_clearance(db,order):
    if reason:=page_blocker(db,order):raise Conflict(reason,code="PAGE_CAP_PENDING")

def approve_extra(db,user,order,identity):
    row=db.scalar(select(PageCharge).where(PageCharge.id==identity,PageCharge.order_id==order.id).with_for_update())
    if row is None:raise NotFound("Extra-page invoice not found")
    if row.approved_at is None:
        row.approved_by=user.id;row.approved_at=datetime.now(UTC);db.get(Quote,row.quote_id).accepted_at=row.approved_at
        audit.record(db,actor_id=user.id,action="order.extra_pages_approved",entity_type="order",entity_id=order.id,meta={"pages":row.page_count,"amount":str(row.amount)})
    db.commit();return page_charges(db,order)
