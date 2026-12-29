"""Entry point of the Central Platform Core — mounts routers, middleware and lifespan."""

import logging
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from pathlib import Path

import stripe
from fastapi import Depends, FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse
from sqlalchemy.exc import SQLAlchemyError

from app.api.v1 import router as api_router
from app.core.config import get_settings
from app.core.errors import DomainError, EligibilityError
from app.repositories.session import get_sessionmaker
from app.services import roles

settings = get_settings()
log = logging.getLogger(__name__)
_FIXTURES_AUDIO = Path(__file__).resolve().parents[1] / "fixtures" / "audio"


@asynccontextmanager
async def lifespan(_: FastAPI) -> AsyncIterator[None]:
    from app.monitoring import start, validate_production
    validate_production(settings)
    start("api")
    try:
        with get_sessionmaker()() as db:
            roles.sync(db)
    except SQLAlchemyError:  # The site still starts. Run the migrations, then restart.
        log.exception("Could not update the permission list")
    yield


app = FastAPI(title=settings.app_name, version="0.1.0", lifespan=lifespan)
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)
from app.security.case_files import guard as case_file_guard

app.include_router(api_router, dependencies=[Depends(case_file_guard)])


@app.exception_handler(DomainError)
def domain_error(_: Request, exc: DomainError) -> JSONResponse:
    body: dict = {"detail": exc.message, "code": exc.code}
    if isinstance(exc, EligibilityError):
        body["reasons"] = exc.reasons
    return JSONResponse(body, status_code=exc.status_code)


@app.exception_handler(stripe.StripeError)
def stripe_error(_: Request, exc: stripe.StripeError) -> JSONResponse:
    log.error("Stripe request failed: %s code=%s request=%s", type(exc).__name__, exc.code, exc.request_id)
    if isinstance(exc, stripe.AuthenticationError | stripe.PermissionError):
        body = {"detail": "Card payments are not set up correctly. Contact support.", "code": "PAYMENTS_NOT_CONFIGURED"}
    else:
        body = {"detail": "We couldn't reach the payment service. Try again shortly.", "code": "PAYMENT_SERVICE_ERROR"}
    return JSONResponse(body, status_code=502)


@app.get("/health", tags=["system"])
def health() -> dict[str, str]:
    return {"status": "ok"}


@app.get("/dev/media/{filename}", tags=["system"], include_in_schema=False)
def dev_media(filename: str) -> FileResponse:
    """Serve seed/demo audio from fixtures/audio when R2 is not configured (local only)."""
    if settings.environment == "production":
        raise HTTPException(status_code=404, detail="Not found")
    if "/" in filename or "\\" in filename or ".." in filename or not filename:
        raise HTTPException(status_code=404, detail="Not found")
    path = (_FIXTURES_AUDIO / filename).resolve()
    if not str(path).startswith(str(_FIXTURES_AUDIO.resolve())) or not path.is_file():
        raise HTTPException(status_code=404, detail="Not found")
    media = "audio/wav" if path.suffix.lower() == ".wav" else "application/octet-stream"
    return FileResponse(path, media_type=media, filename=filename)


@app.get("/ready", tags=["system"])
def ready():
    import redis
    from sqlalchemy import text
    from sqlalchemy.exc import SQLAlchemyError
    checks = {"database": False, "redis": False}
    try:
        with get_sessionmaker()() as db:
            db.execute(text("SELECT 1")); checks["database"] = True
    except SQLAlchemyError:
        log.warning("Database readiness check failed")
    try:
        checks["redis"] = bool(redis.from_url(settings.redis_url,socket_connect_timeout=2,socket_timeout=2).ping())
    except redis.RedisError:
        pass
    return JSONResponse({"ready":all(checks.values()),"checks":checks},status_code=200 if all(checks.values()) else 503)
