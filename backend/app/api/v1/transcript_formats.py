"""Apply a transcript template (V1 to V10) to a finished transcript."""

import uuid
from typing import Literal

from fastapi import APIRouter
from pydantic import BaseModel, Field

from app.security.rbac import CurrentAdmin, DbSession, require_permission
from app.services import intake, transcript_formats

router = APIRouter(prefix="/admin/orders/{order_id}/format", tags=["transcript templates"])
_read = require_permission("orders.view", "qa.view")


class FormatIn(BaseModel):
    version: Literal["V1", "V2", "V3", "V4", "V5", "V6", "V7", "V8", "V9", "V10"]
    details: dict = Field(default_factory=dict, max_length=60)
    stamps: Literal["off", "periodic", "speaker_change"] = "off"
    interval: int = Field(default=60, ge=5, le=3600)
    reference_pages: bool = True
    headings: bool = True


@router.get("", dependencies=[_read])
def format_state(order_id: uuid.UUID, admin: CurrentAdmin, db: DbSession) -> dict:
    return transcript_formats.state(db, intake.owned_order(db, admin, order_id))


@router.post("/preview", dependencies=[_read])
def format_preview(order_id: uuid.UUID, body: FormatIn, admin: CurrentAdmin, db: DbSession) -> dict:
    return transcript_formats.preview(db, intake.owned_order(db, admin, order_id), body.model_dump())


@router.post("", status_code=201, dependencies=[require_permission("orders.edit", "qa.approve")])
def format_apply(order_id: uuid.UUID, body: FormatIn, admin: CurrentAdmin, db: DbSession) -> dict:
    version = transcript_formats.apply(db, admin, intake.owned_order(db, admin, order_id, lock=True), body.model_dump())
    return {"id": str(version.id), "version": version.version}
