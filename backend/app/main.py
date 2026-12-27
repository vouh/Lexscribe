"""Entry point of the Central Platform Core — mounts routers, middleware and lifespan."""

from pathlib import Path

from fastapi import FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse

from app.api.v1 import router as api_router
from app.core.config import get_settings
from app.core.errors import DomainError, EligibilityError

settings = get_settings()
_FIXTURES_AUDIO = Path(__file__).resolve().parents[1] / "fixtures" / "audio"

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
