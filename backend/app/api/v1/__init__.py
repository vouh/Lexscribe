"""Routers grouped by audience. Every non-public router is guarded by security/rbac."""

from fastapi import APIRouter

from . import admin, client, contact, public, worker, production

router = APIRouter(prefix="/api/v1")
router.include_router(public.router)
router.include_router(contact.router)
router.include_router(client.router)
router.include_router(worker.router)
router.include_router(admin.router)
router.include_router(production.router)
