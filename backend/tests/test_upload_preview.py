"""Clients can play and read the files they uploaded, and nobody else's."""

from io import BytesIO
from types import SimpleNamespace

from app.models import MediaFile
from app.models.enums import MediaKind, ScanStatus, UserRole
from app.services import uploads
from tests.conftest import make_worker, token_for
from tests.test_production_e2e import setup_order


def test_only_the_owner_opens_checked_files(client, db, monkeypatch):
    customer, _admin, oid = setup_order(client, db)

    def add(kind, mime):
        row = MediaFile(order_id=oid, r2_key=f"orders/{oid}/original/{kind}", kind=kind, mime_type=mime,
                        size_bytes=4, checksum="x", scan_status=ScanStatus.PENDING)  # fmt: skip
        db.add(row)
        db.commit()
        return row

    audio, pdf = add(MediaKind.ORIGINAL, "audio/mpeg"), add(MediaKind.WORKING, "application/pdf")
    monkeypatch.setattr(uploads, "presign_download", lambda key: f"https://files.example/{key}")
    monkeypatch.setattr(uploads, "r2_configured", lambda: True)
    monkeypatch.setattr(uploads, "_r2_client", lambda: SimpleNamespace(get_object=lambda **_: {"Body": BytesIO(b"%PDF")}))

    def get(row, action, user=customer):
        return client.get(f"/api/v1/client/orders/{oid}/uploads/{row.id}/{action}", headers=token_for(user))

    assert get(audio, "play").status_code == 409 and get(pdf, "view").status_code == 409
    audio.scan_status = pdf.scan_status = ScanStatus.CLEAN
    db.commit()
    assert get(audio, "play").json()["url"].startswith("https://files.example/")
    shown = get(pdf, "view")
    assert shown.content == b"%PDF" and shown.headers["cache-control"] == "private, no-store"
    assert get(audio, "view").status_code == 404 and get(pdf, "play").status_code == 404
    assert get(audio, "play", make_worker(db, role=UserRole.CLIENT)).status_code == 404
    assert get(pdf, "view", make_worker(db)).status_code == 403
    pdf.kind = MediaKind.DISCARDED_UPLOAD
    db.commit()
    assert get(pdf, "view").status_code == 404
