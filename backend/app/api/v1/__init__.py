"""Routers grouped by audience. Every non-public router is guarded by security/rbac."""

from fastapi import APIRouter

from . import account, admin, admin_tasks, client, contact, operations, production, public, worker
from . import support

router = APIRouter(prefix="/api/v1")
router.include_router(public.router)
router.include_router(contact.router)
router.include_router(client.router)
router.include_router(worker.router)
router.include_router(admin.router)
router.include_router(admin_tasks.router)
router.include_router(production.router)
router.include_router(operations.router)
router.include_router(account.router)
router.include_router(support.router)
