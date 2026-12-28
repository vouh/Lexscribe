"""Import the client's existing transcript as an unverified proofreading draft."""

import zipfile
from io import BytesIO

from sqlalchemy import select

from app.core.config import get_settings
from app.core.errors import Conflict
from app.models import MediaFile, TranscriptSegment
from app.models.enums import MediaKind, ScanStatus, SegmentReviewStatus
from app.models.production import OrderIntake
from app.security.signing import _r2_client


def is_scoping(db, order_id):
    intake = db.scalar(select(OrderIntake).where(OrderIntake.order_id == order_id))
    return bool(intake and intake.details.get("service") == "proofreading")


def extract_paragraphs(data, mime_type):
    try:
        return _extract_paragraphs(data, mime_type)
    except Conflict:
        raise
    except Exception as exc:
        raise Conflict(
            "The source transcript could not be read. Supply a valid text-based PDF or DOCX."
        ) from exc


def _extract_paragraphs(data, mime_type):
    if mime_type == "application/pdf":
        import pymupdf

        with pymupdf.open(stream=data, filetype="pdf") as doc:
            return [line.strip() for page in doc for line in page.get_text().splitlines() if line.strip()]
    from docx import Document

    with zipfile.ZipFile(BytesIO(data)) as archive:
        if sum(info.file_size for info in archive.infolist()) > 50_000_000:
            raise Conflict("Expanded source document exceeds the import limit")
    document = Document(BytesIO(data))
    return [p.text.strip() for p in document.paragraphs if p.text.strip()] + [
        c.text.strip() for table in document.tables for row in table.rows for c in row.cells if c.text.strip()
    ]


def import_source(db, order):
    documents = list(
        db.scalars(
            select(MediaFile).where(
                MediaFile.order_id == order.id,
                MediaFile.kind == MediaKind.SOURCE_TRANSCRIPT,
                MediaFile.scan_status == ScanStatus.CLEAN,
            )
        )
    )
    if len(documents) != 1:
        raise Conflict("Upload one scanned source transcript for proofreading")
    source = documents[0]
    if source.size_bytes > 20_000_000:
        raise Conflict("Split the source transcript into a smaller job before review")
    response = _r2_client().get_object(Bucket=get_settings().r2_bucket, Key=source.r2_key)
    try:
        data = response["Body"].read(20_000_001)
    finally:
        response["Body"].close()
    if len(data) > 20_000_000:
        raise Conflict("Source transcript exceeds the import limit")
    paragraphs = extract_paragraphs(data, source.mime_type)
    if not paragraphs:
        raise Conflict("The source transcript has no extractable text. Supply a text-based PDF or DOCX.")
    if db.scalar(select(TranscriptSegment.id).where(TranscriptSegment.order_id == order.id).limit(1)):
        return
    from app.services.intake import document_only

    # With no recording there is nothing to time the text against.
    has_audio = not document_only(db, order)
    for index, text in enumerate(paragraphs):
        db.add(
            TranscriptSegment(
                order_id=order.id,
                segment_index=index,
                start_ms=0,
                end_ms=0,
                text=text,
                source="client",
                timing_estimated=has_audio,
                flagged=True,
                flag_note="Client source transcript. Align this text to the audio and verify it."
                if has_audio
                else "Client document. Check this text and verify it.",
                review_status=SegmentReviewStatus.PENDING,
            )
        )
