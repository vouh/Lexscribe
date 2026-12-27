"""Exercise actual local storage and scanning through the resource API, using isolated test accounts."""

import hashlib
import socket
import struct


def verify():
    import httpx
    import pymupdf
    from botocore.exceptions import ClientError
    from fastapi.testclient import TestClient
    from sqlalchemy import select

    from app.core.config import get_settings
    from app.models import ResourceNote
    from app.models.enums import UserRole
    from app.security.signing import _r2_client
    from tests.conftest import app, get_db, make_worker, token_for
    from tests.conftest import db as db_fixture

    settings = get_settings()
    if settings.r2_endpoint_url != "http://127.0.0.1:19000" or settings.environment != "development":
        raise SystemExit("Use this check only with the isolated local development store.")
    with pymupdf.open() as document:
        document.new_page().insert_text(
            (72, 72), "LexScribe local resource verification. Synthetic data only."
        )
        content = document.tobytes()
    generator = db_fixture.__wrapped__()
    db = next(generator)
    app.dependency_overrides[get_db] = lambda: db
    admin = make_worker(db, role=UserRole.ADMIN)
    customer = make_worker(db, role=UserRole.CLIENT)
    try:
        with TestClient(app) as api:
            response = api.post(
                "/api/v1/admin/resources",
                headers=token_for(admin),
                json={
                    "title": "Local setup verification",
                    "body": "Synthetic resource used to verify storage.",
                    "audience": "client",
                },
            )
            assert response.status_code == 201, "Resource creation failed"
            note_id = response.json()["id"]
            path = f"/api/v1/admin/resources/{note_id}/upload"
            signed = api.post(
                path,
                headers=token_for(admin),
                json={
                    "filename": "storage-verification.pdf",
                    "mime_type": "application/pdf",
                    "size_bytes": len(content),
                },
            )
            assert signed.status_code == 200, "Upload authorization failed"
            data = signed.json()
            for origin in [
                "http://localhost:3000",
                "http://127.0.0.1:3000",
                "http://localhost:3001",
                "http://127.0.0.1:3001",
            ]:
                preflight = httpx.options(
                    data["url"],
                    headers={
                        "Origin": origin,
                        "Access-Control-Request-Method": "PUT",
                        "Access-Control-Request-Headers": "content-type",
                    },
                )
                assert preflight.headers.get("access-control-allow-origin") == origin, (
                    "Browser CORS check failed"
                )
            invalid_origin = httpx.options(
                data["url"],
                headers={
                    "Origin": "https://untrusted.example",
                    "Access-Control-Request-Method": "PUT",
                    "Access-Control-Request-Headers": "content-type",
                },
            )
            assert invalid_origin.headers.get("access-control-allow-origin") != "https://untrusted.example", (
                "Untrusted CORS origin was allowed"
            )
            uploaded = httpx.put(data["url"], headers=data["headers"], content=content, timeout=30)
            assert uploaded.is_success, f"Storage PUT failed ({uploaded.status_code})"
            assert api.get("/api/v1/client/resources", headers=token_for(customer)).json() == [], (
                "Unscanned file was visible"
            )
            verified = api.post(path + "/complete", headers=token_for(admin))
            assert verified.status_code == 200, "Live scan or verified copy failed"
            assert verified.json()["attachment_status"] == "clean", "Clean PDF did not pass scanning"
            notes = api.get("/api/v1/client/resources", headers=token_for(customer))
            assert len(notes.json()) == 1, "Published file did not reach client library"
            route = f"/api/v1/client/resources/{note_id}/file"
            assert api.get(route).status_code == 401, "Unauthenticated download was allowed"
            download = api.get(route, headers=token_for(customer))
            assert download.status_code == 200, "Client file authorization failed"
            actual = httpx.get(download.json()["url"], timeout=30)
            assert (
                actual.is_success
                and hashlib.sha256(actual.content).digest() == hashlib.sha256(content).digest()
            ), "Downloaded bytes differ"
            note = db.scalar(select(ResourceNote))
            public = httpx.get(
                settings.r2_endpoint_url + "/" + settings.r2_bucket + "/" + note.attachment_key
            )
            assert public.status_code in {401, 403}, "Stored file is publicly accessible"
            # A changed ETag must never be accepted for the verified-source copy.
            try:
                _r2_client().copy_object(
                    Bucket=settings.r2_bucket,
                    Key=note.attachment_key + ".rejected-copy",
                    CopySource={"Bucket": settings.r2_bucket, "Key": note.attachment_key},
                    CopySourceIfMatch='"wrong-etag"',
                )
            except ClientError as exc:
                assert exc.response["ResponseMetadata"]["HTTPStatusCode"] == 412
            else:
                raise AssertionError("Storage did not enforce the verified-copy precondition")
            print(
                "PASS: browser upload, real clean scan, private client download, unchanged bytes and audience gates."
            )
    finally:
        app.dependency_overrides.clear()
        generator.close()
    # Standard harmless EICAR test data is sent in memory to the scanner, never written to Windows disk.
    eicar = b"X5O!P%@AP[4\\PZX54(P^)7CC)7}$EICAR-STANDARD-ANTIVIRUS-TEST-FILE!$H+H*"
    with socket.create_connection((settings.clamav_host, settings.clamav_port), timeout=30) as scanner:
        scanner.sendall(b"zINSTREAM\0" + struct.pack("!I", len(eicar)) + eicar + struct.pack("!I", 0))
        result = b""
        while b"\0" not in result:
            part = scanner.recv(1024)
            if not part:
                break
            result += part
        assert b"FOUND" in result, "Scanner did not detect the standard antivirus test string"
    print("PASS: antivirus detection using the harmless EICAR test string.")


if __name__ == "__main__":
    verify()
