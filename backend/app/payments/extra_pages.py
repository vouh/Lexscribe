"""Separate Checkout for approved overrun invoices; original invoices stay immutable."""
from sqlalchemy import select

from app import audit
from app.core.config import get_settings
from app.core.errors import Conflict, NotFound
from app.models import PageCharge, Quote
from app.payments.checkout import apply_paid_session, stripe_client


def checkout(db,user,order,identity):
    charge=db.scalar(select(PageCharge).where(PageCharge.id==identity,PageCharge.order_id==order.id).with_for_update())
    if charge is None:raise NotFound("Extra-page invoice not found")
    if charge.approved_at is None:raise Conflict("Accept the additional-page quotation before paying")
    quote=db.get(Quote,charge.quote_id)
    base=get_settings().app_base_url.rstrip('/')
    returned=f"{base}/client/invoices?order={order.id}"
    if quote.payment_status=="paid":return {"url":returned}
    client=stripe_client()
    if quote.checkout_session_id:
        session=client.v1.checkout.sessions.retrieve(quote.checkout_session_id)
        if session.status=="open":return {"url":session.url}
        if session.status=="complete":
            if session.payment_status=="paid":
                apply_paid_session(db,{"id":session.id,"type":"checkout.session.completed","data":{"object":session.to_dict()}})
            return {"url":returned}
    metadata={"quote_id":str(quote.id),"order_id":str(order.id),"stage":"full","billing_code":quote.billing_code}
    session=client.v1.checkout.sessions.create({"mode":"payment","metadata":metadata,"payment_intent_data":{"metadata":metadata},"line_items":[{"quantity":1,"price_data":{"currency":quote.currency.lower(),"unit_amount":int(charge.amount*100),"product_data":{"name":f"LexScribe {quote.billing_code} additional pages"}}}],"success_url":returned,"cancel_url":returned},options={"idempotency_key":f"extra-pages-{charge.id}-{quote.checkout_session_id or 'initial'}"})
    quote.checkout_session_id=session.id
    audit.record(db,actor_id=user.id,action="checkout.started",entity_type="quote",entity_id=quote.id,meta={"stage":"extra_pages"})
    db.commit();return {"url":session.url}
