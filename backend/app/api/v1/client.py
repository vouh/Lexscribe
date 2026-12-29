import uuid
from datetime import datetime

from fastapi import APIRouter, HTTPException, status
from pydantic import BaseModel
from sqlalchemy import select

from app.models import Order
from app.models.enums import UserRole
from app.models.production import DeliveryVersion
from app.security.rbac import CurrentUser, DbSession
from app.services import final_copy, stages
from app.services.delivery import latest

router = APIRouter(prefix="/client", tags=["client"])


@router.get("/resources")
def client_resources(user: CurrentUser, db: DbSession):
    from app.services import resources

    if user.role not in {UserRole.CLIENT, UserRole.SUPER_ADMIN}:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Client access only")
    return resources.list_published(db, audience="client")


@router.get("/resources/{note_id}/view")
def client_resource_view(note_id: uuid.UUID, user: CurrentUser, db: DbSession, download: bool = False):
    from app.services import resources

    return resources.open_file(db, user, note_id, audience="client", download=download)


@router.get("/resources/{note_id}/file")
def client_resource_file(note_id: uuid.UUID, user: CurrentUser, db: DbSession):
    from app.services import resources

    return resources.file_url(db, user, note_id, audience="client")


class DeliverySegment(BaseModel):
    start_ms: int
    speaker: str | None
    text: str


class ClientDelivery(BaseModel):
    id: uuid.UUID
    reference: str
    matter_name: str | None
    delivered_at: datetime | None
    version_id: uuid.UUID
    version: int
    attachments: list[dict]
    formats: list[str]
    transcript: list[DeliverySegment]


@router.get("/deliveries", response_model=list[ClientDelivery])
def list_deliveries(user: CurrentUser, db: DbSession) -> list[ClientDelivery]:
    # Super admins may open the client dashboard and see every delivery (oversight / testing).
    if user.role not in (UserRole.CLIENT, UserRole.SUPER_ADMIN):
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Client access only")
    query = select(Order).where(Order.id.in_(select(DeliveryVersion.order_id).where(DeliveryVersion.pushed_at.is_not(None))))
    if user.role == UserRole.CLIENT:
        query = query.where(Order.client_id == user.id)
    orders = db.scalars(query).all()
    deliveries = []
    for order in orders:
        if not stages.client_can_open(db, order):
            continue
        frozen = latest(db, order.id, pushed_only=True)
        if frozen is None:
            continue
        deliveries.append(
            ClientDelivery(
                id=order.id,
                reference=order.reference,
                matter_name=frozen.snapshot.get("matter_name"),
                delivered_at=frozen.pushed_at,
                version_id=frozen.id,
                version=frozen.version,
                attachments=final_copy.listed(db, frozen.id),
                formats=[f for f in ("pdf", "docx") if getattr(frozen, f)],
                transcript=[DeliverySegment(**segment) for segment in frozen.snapshot.get("transcript", [])],
            )
        )
    return sorted(deliveries, key=lambda d: d.delivered_at, reverse=True)
