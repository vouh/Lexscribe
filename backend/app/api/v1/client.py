import uuid
from datetime import datetime

from fastapi import APIRouter, HTTPException, status
from pydantic import BaseModel
from sqlalchemy import select

from app.models import Order
from app.models.enums import OrderStatus, UserRole
from app.security.rbac import CurrentUser, DbSession

router = APIRouter(prefix="/client", tags=["client"])


class DeliverySegment(BaseModel):
    start_ms: int
    speaker: str | None
    text: str


class ClientDelivery(BaseModel):
    id: uuid.UUID
    reference: str
    matter_name: str | None
    delivered_at: datetime | None
    transcript: list[DeliverySegment]


@router.get("/deliveries", response_model=list[ClientDelivery])
def list_deliveries(user: CurrentUser, db: DbSession) -> list[ClientDelivery]:
    # Super admins may open the client dashboard and see every delivery (oversight / testing).
    if user.role not in (UserRole.CLIENT, UserRole.SUPER_ADMIN):
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Client access only")
    query = select(Order).where(Order.status == OrderStatus.DELIVERED)
    if user.role == UserRole.CLIENT:
        query = query.where(Order.client_id == user.id)
    orders = db.scalars(query.order_by(Order.updated_at.desc().nullslast(), Order.created_at.desc())).all()
    deliveries = []
    for order in orders:
        from app.services.delivery import latest
        frozen = latest(db, order.id)
        if frozen is None:
            continue
        deliveries.append(
            ClientDelivery(
                id=order.id,
                reference=order.reference,
                matter_name=frozen.snapshot.get("matter_name"),
                delivered_at=order.updated_at or order.created_at,
                transcript=[DeliverySegment(**segment) for segment in frozen.snapshot.get("transcript", [])],
            )
        )
    return deliveries
