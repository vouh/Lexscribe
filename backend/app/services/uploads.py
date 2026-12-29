"""Private direct uploads, server-side checksums, virus scanning and duration checks."""

import hashlib
import json
import socket
import struct
import subprocess
import uuid
from pathlib import PurePath

from sqlalchemy import func, select

from app import audit
from app.core.config import get_settings
from app.core.errors import Conflict, DomainError, NotFound
from app.models import MediaFile
from app.models.enums import MediaKind, OrderStatus, ScanStatus
from app.security.signing import _r2_client, presign_download, r2_configured


def initiate(db, user, order, body):
    if order.status not in {OrderStatus.ORDER_RECEIVED, OrderStatus.INTAKE_REVIEW}:
        raise Conflict("Uploads close when production starts")
    if not r2_configured():
        raise Conflict("Private file storage is not configured", code="STORAGE_NOT_CONFIGURED")
    if body.kind == "recording" and not body.mime_type.startswith(("audio/", "video/")):
        raise DomainError("Recording uploads must be audio or video")
    if body.kind != "recording" and body.mime_type.startswith(("audio/", "video/")):
        raise DomainError("Upload audio and video as recordings")
    settings = get_settings()
    if body.size_bytes > settings.max_upload_bytes:
        raise DomainError("File exceeds the upload limit")
    suffix = PurePath(body.filename.replace("\\", "/")).suffix.lower()
    if suffix not in {".mp3", ".wav", ".m4a", ".ogg", ".webm", ".mp4", ".pdf", ".docx"}:
        raise DomainError("Unsupported file extension")
    media = MediaFile(
        id=uuid.uuid4(),
        order_id=order.id,
        r2_key=f"orders/{order.id}/quarantine/{uuid.uuid4().hex}{suffix}",
        kind=MediaKind.ORIGINAL
        if body.kind == "recording"
        else MediaKind.SOURCE_TRANSCRIPT
        if body.kind == "transcript"
        else MediaKind.WORKING,
        mime_type=body.mime_type,
        size_bytes=body.size_bytes,
        checksum="",
        scan_status=ScanStatus.PENDING,
        version=(db.scalar(select(func.max(MediaFile.version)).where(MediaFile.order_id == order.id)) or 0)
        + 1,
    )
    db.add(media)
    if body.size_bytes > 16 * 1024 * 1024:
        from app.services import multipart
        db.flush()
        result = multipart.start(db, media)
        audit.record(db, actor_id=user.id, action="media.upload_authorized", entity_type="media_file", entity_id=media.id)
        db.commit()
        return result
    signed = _r2_client().generate_presigned_url(
        "put_object",
        Params={
            "Bucket": settings.r2_bucket,
            "Key": media.r2_key,
            "ContentType": body.mime_type,
            "ContentLength": body.size_bytes,
        },
        ExpiresIn=settings.presigned_url_ttl_seconds,
    )
    audit.record(
        db, actor_id=user.id, action="media.upload_authorized", entity_type="media_file", entity_id=media.id
    )
    db.commit()
    return {"id": str(media.id), "url": signed, "method": "PUT", "headers": {"Content-Type": body.mime_type}}


def require_scanner() -> None:
    if not get_settings().clamav_host:
        raise Conflict(
            "Virus scanning is not configured. The file was not accepted.", code="SCANNER_NOT_CONFIGURED"
        )


def scan(chunks) -> bool:
    """True when the virus scanner calls the content clean, False when it finds something."""
    require_scanner()
    settings = get_settings()
    result = bytearray()
    with socket.create_connection((settings.clamav_host, settings.clamav_port), timeout=60) as scanner:
        scanner.sendall(b"zINSTREAM\0")
        for chunk in chunks:
            if chunk:
                scanner.sendall(struct.pack("!I", len(chunk)) + chunk)
        scanner.sendall(struct.pack("!I", 0))
        while len(result) < 4096:
            chunk = scanner.recv(1024)
            if not chunk:
                break
            result.extend(chunk)
            if b"\0" in chunk:
                break
    status = result.decode("utf-8", "replace").strip("\0\r\n ")
    if status.endswith("FOUND"):
        return False
    if not status.endswith("OK"):
        raise Conflict("The virus scanner could not complete. The file was not accepted.")
    return True


def verify_object(media):
    """Return a checksum and measured duration only after a real clean scan."""
    settings = get_settings()
    require_scanner()
    client = _r2_client()
    response = client.get_object(Bucket=settings.r2_bucket, Key=media.r2_key)
    if response["ContentLength"] != media.size_bytes:
        response["Body"].close()
        raise DomainError("Uploaded size differs from the declared size")
    etag = response["ETag"]
    digest = hashlib.sha256()
    body = response["Body"]

    def chunks():
        for chunk in body.iter_chunks(chunk_size=65536):
            digest.update(chunk)
            yield chunk

    try:
        clean = scan(chunks())
    finally:
        body.close()
    if not clean:
        return digest.hexdigest(), None, False, etag
    duration = None
    if media.kind == MediaKind.ORIGINAL:
        try:
            probe = subprocess.run(
                [
                    "ffprobe",
                    "-v",
                    "error",
                    "-show_entries",
                    "format=duration",
                    "-of",
                    "json",
                    presign_download(media.r2_key),
                ],
                capture_output=True,
                timeout=90,
                check=True,
            )
            duration = max(1, round(float(json.loads(probe.stdout)["format"]["duration"])))
        except (OSError, ValueError, KeyError, subprocess.SubprocessError):
            raise Conflict(
                "Audio duration verification failed. The file remains quarantined.",
                code="DURATION_UNVERIFIED",
            )
    return digest.hexdigest(), duration, True, etag


def complete(db, user, order, media_id):
    if order.status not in {OrderStatus.ORDER_RECEIVED, OrderStatus.INTAKE_REVIEW}:
        raise Conflict("Uploads close when production starts")
    media = db.get(MediaFile, media_id)
    if media is None or media.order_id != order.id:
        raise NotFound("Upload not found")
    if media.kind == MediaKind.DISCARDED_UPLOAD:
        raise Conflict("This upload was removed from the order. Upload a replacement file.")
    if media.scan_status == ScanStatus.CLEAN:
        return {"scan_status": "clean"}
    from app.models import MultipartUpload
    if db.get(MultipartUpload, media.id):
        from app.services.multipart import assemble
        assemble(db, order, media.id)
    checksum, duration, clean, etag = verify_object(media)
    if clean:
        settings = get_settings()
        # Freeze to a key that the upload URL cannot overwrite.
        final_key = media.r2_key.replace("/quarantine/", "/original/")
        _r2_client().copy_object(
            Bucket=settings.r2_bucket,
            Key=final_key,
            CopySource={"Bucket": settings.r2_bucket, "Key": media.r2_key},
            CopySourceIfMatch=etag,
        )
        media.r2_key = final_key
    media.checksum = checksum
    media.duration_seconds = duration
    media.scan_status = ScanStatus.CLEAN if clean else ScanStatus.INFECTED
    audit.record(
        db,
        actor_id=user.id,
        action="media.scan_completed",
        entity_type="media_file",
        entity_id=media.id,
        meta={"clean": clean, "checksum": checksum, "duration_seconds": duration},
    )
    db.commit()
    return {"scan_status": media.scan_status.value, "duration_seconds": duration}


MAX_PREVIEW_BYTES = 50_000_000


def _viewable(db, user, order, media_id, *, recording):
    """A checked file on this order. Nothing is opened before its virus scan passes."""
    from app.security.case_files import require
    require(db, user)
    media = db.get(MediaFile, media_id)
    kinds = {MediaKind.ORIGINAL} if recording else {MediaKind.SOURCE_TRANSCRIPT, MediaKind.WORKING}
    if media is None or media.order_id != order.id or media.kind not in kinds:
        raise NotFound("File not found")
    if media.scan_status != ScanStatus.CLEAN:
        raise Conflict("This file hasn't passed its security check yet")
    audit.record(db, actor_id=user.id, action="media.viewed", entity_type="media_file", entity_id=media.id)
    return media


def play(db, user, order, media_id):
    """A short-lived link the browser can play a recording from."""
    media = _viewable(db, user, order, media_id, recording=True)
    url = presign_download(media.r2_key)
    if url is None:
        raise Conflict("Private file storage is not configured", code="STORAGE_NOT_CONFIGURED")
    db.commit()
    return {"url": url}


def read_document(media) -> bytes:
    if media.size_bytes > MAX_PREVIEW_BYTES:
        raise Conflict("This document is too large to open here")
    if not r2_configured():
        raise Conflict("Private file storage is not configured", code="STORAGE_NOT_CONFIGURED")
    return _r2_client().get_object(Bucket=get_settings().r2_bucket, Key=media.r2_key)["Body"].read()


def view(db, user, order, media_id):
    """A document's bytes. Storage only lets browsers upload, so a page can't read it from there."""
    media = _viewable(db, user, order, media_id, recording=False)
    data = read_document(media)
    db.commit()
    return data, media.mime_type


def discard(db, user, order, media_id):
    if order.status not in {OrderStatus.ORDER_RECEIVED, OrderStatus.INTAKE_REVIEW} or order.accepted_quote_id:
        raise Conflict("Resolve accepted payment terms with the administrator before replacing files")
    media = db.get(MediaFile, media_id)
    if media is None or media.order_id != order.id:
        raise NotFound("Upload not found")
    from app.services.multipart import abort
    abort(db, media)
    original_kind = media.kind.value
    media.kind = MediaKind.DISCARDED_UPLOAD
    audit.record(
        db,
        actor_id=user.id,
        action="media.upload_discarded",
        entity_type="media_file",
        entity_id=media.id,
        meta={"previous_kind": original_kind, "storage_retained": True},
    )
    db.commit()
    return {"discarded": True}
