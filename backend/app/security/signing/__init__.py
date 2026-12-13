"""Presigned-URL broker: short-lived signed links to private R2 objects. Media bytes never pass through the API."""

from functools import lru_cache

import boto3

from app.core.config import get_settings


@lru_cache
def _r2_client():
    s = get_settings()
    return boto3.client(
        "s3",
        endpoint_url=s.r2_endpoint_url,
        aws_access_key_id=s.r2_access_key_id,
        aws_secret_access_key=s.r2_secret_access_key,
        region_name="auto",
    )


def r2_configured() -> bool:
    s = get_settings()
    return bool(s.r2_endpoint_url and s.r2_access_key_id and s.r2_secret_access_key)


def presign_download(r2_key: str) -> str | None:
    """Return a GET URL valid for presigned_url_ttl_seconds, or None when R2 is not configured."""
    if not r2_configured():
        return None
    s = get_settings()
    return _r2_client().generate_presigned_url(
        "get_object",
        Params={"Bucket": s.r2_bucket, "Key": r2_key},
        ExpiresIn=s.presigned_url_ttl_seconds,
    )
