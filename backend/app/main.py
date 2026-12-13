"""Entry point of the Central Platform Core — mounts routers, middleware and lifespan."""

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app.api.v1 import router as api_router
from app.core.config import get_settings
from app.core.errors import DomainError, EligibilityError

settings = get_settings()

app = FastAPI(title=settings.app_name, version="0.1.0")
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)
app.include_router(api_router)


@app.exception_handler(DomainError)
def domain_error(_: Request, exc: DomainError) -> JSONResponse:
    body: dict = {"detail": exc.message, "code": exc.code}
    if isinstance(exc, EligibilityError):
        body["reasons"] = exc.reasons
    return JSONResponse(body, status_code=exc.status_code)


@app.get("/health", tags=["system"])
def health() -> dict[str, str]:
    return {"status": "ok"}
