"""The path of an order: start it, do document work on it, and hand it back."""

import uuid
from datetime import datetime
from decimal import Decimal
from typing import Annotated, Literal
from urllib.parse import quote, unquote

from fastapi import APIRouter, Depends, Header, Request
from fastapi.responses import Response
from pydantic import BaseModel, Field

from app.core.errors import DomainError
from app.models import User
from app.models.enums import ADMIN_ROLES
from app.security.rbac import (
    CurrentAdmin,
    CurrentUser,
    DbSession,
    current_admin,
    current_worker,
    require_permission,
)
from app.services import document_work, intake, start_work

router = APIRouter(tags=["work"])


def _task_viewer(user: CurrentUser) -> User:
    """Workers on their own tasks, and admins reviewing them."""
    return current_admin(user) if user.role in ADMIN_ROLES else current_worker(user)


TaskViewer = Annotated[User, Depends(_task_viewer)]


async def _document_body(request: Request) -> bytes:
    data = bytearray()
    async for chunk in request.stream():
        data += chunk
        if len(data) > document_work.MAX_BYTES:
            raise DomainError("The finished document can be up to 20 MB", code="FILE_TOO_LARGE")
    return bytes(data)


def _file(data: bytes, mime: str, name: str) -> Response:
    return Response(
        data,
        media_type=mime,
        headers={
            "Content-Disposition": f'attachment; filename="{name}"; filename*=UTF-8\'\'{quote(name)}',
            "Cache-Control": "private, no-store",
            "X-Content-Type-Options": "nosniff",
        },
    )


@router.get("/work/{task_id}")
def brief(task_id: uuid.UUID, user: TaskViewer, db: DbSession):
    return document_work.brief(db, user, task_id)


@router.get("/work/{task_id}/originals/{media_id}")
def original(task_id: uuid.UUID, media_id: uuid.UUID, user: TaskViewer, db: DbSession):
    return _file(*document_work.original(db, user, task_id, media_id))


@router.put("/work/{task_id}/finished")
def upload(
    task_id: uuid.UUID,
    user: TaskViewer,
    db: DbSession,
    x_file_name: Annotated[str, Header(max_length=1000)],
    data: Annotated[bytes, Depends(_document_body)],
):
    """The file is the request body; its name travels URL-encoded in a header."""
    document_work.upload(db, user, task_id, unquote(x_file_name), data)
    return document_work.brief(db, user, task_id)


@router.get("/work/{task_id}/finished/{kind}")
def finished(task_id: uuid.UUID, kind: Literal["pdf", "docx"], user: TaskViewer, db: DbSession):
    return _file(*document_work.finished(db, user, task_id, kind))


@router.delete("/work/{task_id}/finished/{kind}")
def remove(task_id: uuid.UUID, kind: Literal["pdf", "docx"], user: TaskViewer, db: DbSession):
    document_work.remove(db, user, task_id, kind)
    return document_work.brief(db, user, task_id)


class SubmitIn(BaseModel):
    checked: bool = False


@router.post("/work/{task_id}/submit")
def submit(task_id: uuid.UUID, body: SubmitIn, user: TaskViewer, db: DbSession):
    document_work.submit(db, user, task_id, checked=body.checked)
    return document_work.brief(db, user, task_id)


class StartIn(BaseModel):
    override_reason: str | None = Field(default=None,max_length=2000)
    due_at: datetime
    worker_id: uuid.UUID | None = None
    estimated_pay: Decimal = Field(ge=0, max_digits=12, decimal_places=2)
    pay_currency: str = Field(default="USD", pattern=r"^[A-Za-z]{3}$")


@router.get("/admin/orders/{order_id}/start", dependencies=[require_permission("orders.edit", "tasks.edit")])
def start_options(order_id: uuid.UUID, admin: CurrentAdmin, db: DbSession):
    return start_work.options(db, intake.owned_order(db, admin, order_id))


@router.post("/admin/orders/{order_id}/start", status_code=201, dependencies=[require_permission("orders.edit", "tasks.edit")])
def start(order_id: uuid.UUID, body: StartIn, admin: CurrentAdmin, db: DbSession):
    order = intake.owned_order(db, admin, order_id, lock=True)
    task = start_work.start(db, admin, order, **body.model_dump())
    return {"task_id": str(task.id), "role": task.role.value}
