"""Prepare, provision and check isolated local storage. Never prints credentials."""

import argparse
import secrets
import socket
from pathlib import Path

from dotenv import dotenv_values, set_key

ROOT = Path(__file__).resolve().parents[2]
ENV = ROOT / ".env.private-storage"


def prepare():
    from app.core.config import get_settings

    settings = get_settings()
    if settings.environment != "development":
        raise SystemExit("This setup is for the Windows development machine only.")
    if settings.r2_endpoint_url and settings.r2_endpoint_url != "http://127.0.0.1:19000":
        raise SystemExit(
            "Existing storage is configured. Keep it and review the settings before replacing it."
        )
    if not ENV.exists():
        values = {
            "LEXSCRIBE_APP_USER": "LSAPP" + secrets.token_hex(8).upper(),
            "LEXSCRIBE_APP_PASSWORD": secrets.token_urlsafe(36),
        }
        with ENV.open("x", encoding="utf-8") as stream:
            stream.write("# Private local development credentials. Do not commit.\n")
            for key, value in values.items():
                stream.write(f"{key}={value}\n")
    values = dotenv_values(ENV)
    required = {"LEXSCRIBE_APP_USER", "LEXSCRIBE_APP_PASSWORD"}
    if any(not values.get(key) for key in required):
        raise SystemExit(
            "The private storage environment file is incomplete; existing keys were not changed."
        )
    overlay = ROOT / "backend/.env.local"
    overlay.touch(exist_ok=True)
    updates = {
        "R2_ENDPOINT_URL": "http://127.0.0.1:19000",
        "R2_BUCKET": "lexscribe-private",
        "R2_ACCESS_KEY_ID": values["LEXSCRIBE_APP_USER"],
        "R2_SECRET_ACCESS_KEY": values["LEXSCRIBE_APP_PASSWORD"],
        "R2_REGION": "us-east-1",
        "R2_FORCE_PATH_STYLE": "true",
        "CLAMAV_HOST": "127.0.0.1",
        "CLAMAV_PORT": "13310",
    }
    for key, value in updates.items():
        set_key(str(overlay), key, value)
    print("Local credentials prepared; backend configuration updated. Secrets were not printed.")


def bootstrap():
    from botocore.exceptions import ClientError

    from app.core.config import get_settings
    from app.security.signing import _r2_client

    settings = get_settings()
    if settings.r2_endpoint_url != "http://127.0.0.1:19000":
        raise SystemExit("This initializer only configures the isolated local store.")
    client = _r2_client()
    try:
        client.head_bucket(Bucket=settings.r2_bucket)
    except ClientError as exc:
        if exc.response["ResponseMetadata"]["HTTPStatusCode"] != 404:
            raise
        client.create_bucket(Bucket=settings.r2_bucket)
    client.delete_bucket_policy(Bucket=settings.r2_bucket)
    client.put_bucket_cors(
        Bucket=settings.r2_bucket,
        CORSConfiguration={
            "CORSRules": [
                {
                    "AllowedOrigins": [
                        "http://localhost:3000",
                        "http://127.0.0.1:3000",
                        "http://localhost:3001",
                        "http://127.0.0.1:3001",
                    ],
                    "AllowedMethods": ["GET", "HEAD", "PUT"],
                    "AllowedHeaders": ["Content-Type"],
                    "ExposeHeaders": ["ETag"],
                    "MaxAgeSeconds": 3600,
                }
            ]
        },
    )
    print("Private local bucket and exact-origin browser upload policy configured.")


def check():
    from app.core.config import get_settings
    from app.security.signing import _r2_client

    settings = get_settings()
    _r2_client().head_bucket(Bucket=settings.r2_bucket)
    with socket.create_connection((settings.clamav_host, settings.clamav_port), timeout=5) as stream:
        stream.sendall(b"zPING\0")
        if b"PONG" not in stream.recv(128):
            raise SystemExit("Scanner did not answer PING.")
    print("Application bucket access and scanner PING passed.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("action", choices=["prepare", "bootstrap", "check"])
    {"prepare": prepare, "bootstrap": bootstrap, "check": check}[parser.parse_args().action]()
