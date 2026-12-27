"""Presigned-URL broker: short-lived signed links to private R2 objects. Media bytes never pass through the API.

Local-dev escape hatch: keys prefixed with ``local:`` resolve to ``GET /dev/media/<file>`` so seed demos
work without Cloudflare R2.
"""

from functools import lru_cache

import boto3
from botocore.config import Config

from app.core.config import get_settings

LOCAL_MEDIA_PREFIX = "local:"


@lru_cache
def _r2_client():
    s = get_settings()
    return boto3.client(
        "s3",
        endpoint_url=s.r2_endpoint_url,
        aws_access_key_id=s.r2_access_key_id,
        aws_secret_access_key=s.r2_secret_access_key,
        region_name=s.r2_region,
        config=Config(signature_version="s3v4", s3={"addressing_style": "path" if s.r2_force_path_style else "auto"}),
    )


def r2_configured() -> bool:
    s = get_settings()
    return bool(s.r2_endpoint_url and s.r2_access_key_id and s.r2_secret_access_key)


def local_media_filename(r2_key: str) -> str | None:
    if not r2_key.startswith(LOCAL_MEDIA_PREFIX):
        return None
    name = r2_key.removeprefix(LOCAL_MEDIA_PREFIX).strip()
    if not name or "/" in name or "\\" in name or ".." in name:
        return None
    return name


def presign_download(r2_key: str) -> str | None:
    """Return a GET URL valid for presigned_url_ttl_seconds, or a local /dev/media URL, or None."""
    local_name = local_media_filename(r2_key)
    if local_name:
        base = (get_settings().api_public_url or "http://127.0.0.1:8000").rstrip("/")
        return f"{base}/dev/media/{local_name}"
    if not r2_configured():
        return None
    s = get_settings()
    return _r2_client().generate_presigned_url(
        "get_object",
        Params={"Bucket": s.r2_bucket, "Key": r2_key},
        ExpiresIn=s.presigned_url_ttl_seconds,
    )
