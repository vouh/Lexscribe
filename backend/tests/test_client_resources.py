"""Admin publishing, audience isolation and verified private resource attachments."""

from types import SimpleNamespace

from app.models.enums import UserRole
from app.security import signing
from tests.conftest import make_worker, token_for


def create(client, admin, **changes):
    body = {"title": "Client guide", "body": "How to prepare your recordings.", "audience": "client"}
    body.update(changes)
    response = client.post("/api/v1/admin/resources", headers=token_for(admin), json=body)
    assert response.status_code == 201, response.text
    return response.json()


def test_clients_have_a_separate_authenticated_published_library(client, db):
    admin = make_worker(db, role=UserRole.ADMIN)
    customer = make_worker(db, role=UserRole.CLIENT)
    worker = make_worker(db)
    visible = create(client, admin)
    create(client, admin, title="Draft", is_published=False)
    create(client, admin, title="Worker handbook", audience="worker")
    assert client.get("/api/v1/client/resources").status_code == 401
    assert client.get("/api/v1/client/resources", headers=token_for(worker)).status_code == 403
    resources = client.get("/api/v1/client/resources", headers=token_for(customer)).json()
    assert [n["id"] for n in resources] == [visible["id"]]
    notes = client.get("/api/v1/worker/resources", headers=token_for(worker)).json()
    assert [n["title"] for n in notes] == ["Worker handbook"]
    assert client.post("/api/v1/admin/resources", headers=token_for(customer), json={}).status_code == 403
    url = f"/api/v1/admin/resources/{visible['id']}"
    assert client.patch(url, headers=token_for(admin), json={"is_published": False}).status_code == 200
    assert client.get("/api/v1/client/resources", headers=token_for(customer)).json() == []


def test_legacy_worker_notes_and_worker_agreement_do_not_move_to_clients(client, db):
    admin = make_worker(db, role=UserRole.ADMIN)
    worker = make_worker(db)
    # The existing admin API defaults to worker audience for backwards compatibility.
    old = client.post(
        "/api/v1/admin/resources",
        headers=token_for(admin),
        json={
            "title": "Worker NDA",
            "body": "Worker agreement text",
            "category": "nda",
        },
    )
    assert old.status_code == 201 and old.json()["audience"] == "worker"
    create(client, admin, title="Client policy", category="nda")
    agreement = client.get("/api/v1/worker/confidentiality-agreement", headers=token_for(worker))
    assert agreement.status_code == 200 and agreement.json()["body"] == "Worker agreement text"


def test_admin_file_upload_is_hidden_until_clean_and_downloads_are_scoped(client, db, monkeypatch):
    from app.services import uploads

    admin, customer, worker = (
        make_worker(db, role=UserRole.ADMIN),
        make_worker(db, role=UserRole.CLIENT),
        make_worker(db),
    )
    note = create(client, admin)
    params = []
    copies = []
    fake = SimpleNamespace(
        generate_presigned_url=lambda operation, **kwargs: (
            params.append((operation, kwargs)) or "https://private.example/signed"
        ),
        copy_object=lambda **kwargs: copies.append(kwargs),
    )
    monkeypatch.setattr(signing, "r2_configured", lambda: True)
    monkeypatch.setattr(signing, "_r2_client", lambda: fake)
    route = f"/api/v1/admin/resources/{note['id']}/upload"
    body = {"filename": "Recording preparation.pdf", "mime_type": "application/pdf", "size_bytes": 100}
    started = client.post(route, headers=token_for(admin), json=body)
    assert started.status_code == 200, started.text
    assert "/quarantine/" in params[-1][1]["Params"]["Key"]
    assert client.get("/api/v1/client/resources", headers=token_for(customer)).json() == []
    assert client.post(route, headers=token_for(customer), json=body).status_code == 403
    assert (
        client.get(f"/api/v1/client/resources/{note['id']}/file", headers=token_for(customer)).status_code
        == 404
    )

    monkeypatch.setattr(uploads, "verify_object", lambda file: ("a" * 64, None, True, '"verified-etag"'))
    done = client.post(route + "/complete", headers=token_for(admin))
    assert done.status_code == 200 and done.json()["attachment_status"] == "clean"
    assert copies[0]["CopySourceIfMatch"] == '"verified-etag"'
    assert "/published/" in copies[0]["Key"]
    listed = client.get("/api/v1/client/resources", headers=token_for(customer)).json()
    assert listed[0]["attachment_name"] == body["filename"] and "attachment_key" not in listed[0]
    file_route = f"/api/v1/client/resources/{note['id']}/file"
    assert client.get(file_route).status_code == 401
    assert client.get(file_route, headers=token_for(worker)).status_code == 403
    download = client.get(file_route, headers=token_for(customer))
    assert download.status_code == 200 and download.json()["url"].startswith("https://private.example/")
    assert params[-1][0] == "get_object" and "/published/" in params[-1][1]["Params"]["Key"]
    assert "attachment;" in params[-1][1]["Params"]["ResponseContentDisposition"]
    client.patch(
        f"/api/v1/admin/resources/{note['id']}", headers=token_for(admin), json={"is_published": False}
    )
    assert client.get(file_route, headers=token_for(customer)).status_code == 404


def test_infected_resources_stay_hidden_and_invalid_uploads_are_rejected(client, db, monkeypatch):
    from app.services import uploads

    admin, customer = make_worker(db, role=UserRole.ADMIN), make_worker(db, role=UserRole.CLIENT)
    note = create(client, admin)
    monkeypatch.setattr(signing, "r2_configured", lambda: True)
    monkeypatch.setattr(
        signing, "_r2_client", lambda: SimpleNamespace(generate_presigned_url=lambda *a, **k: "signed")
    )
    route = f"/api/v1/admin/resources/{note['id']}/upload"
    bad = client.post(
        route,
        headers=token_for(admin),
        json={"filename": "bad.exe", "mime_type": "application/pdf", "size_bytes": 100},
    )
    assert bad.status_code == 400
    oversized = client.post(
        route,
        headers=token_for(admin),
        json={"filename": "large.pdf", "mime_type": "application/pdf", "size_bytes": 10_000_001},
    )
    assert oversized.status_code == 422
    client.post(
        route,
        headers=token_for(admin),
        json={"filename": "bad.pdf", "mime_type": "application/pdf", "size_bytes": 100},
    )
    monkeypatch.setattr(uploads, "verify_object", lambda file: ("a" * 64, None, False, "etag"))
    assert (
        client.post(route + "/complete", headers=token_for(admin)).json()["attachment_status"] == "infected"
    )
    assert client.get("/api/v1/client/resources", headers=token_for(customer)).json() == []


def test_links_are_validated_and_admin_can_retarget_and_delete_resources(client, db):
    admin, customer, worker = (
        make_worker(db, role=UserRole.ADMIN),
        make_worker(db, role=UserRole.CLIENT),
        make_worker(db),
    )
    invalid = client.post(
        "/api/v1/admin/resources",
        headers=token_for(admin),
        json={
            "title": "Bad link",
            "body": "Bad",
            "audience": "client",
            "link_url": "javascript:alert(1)",
        },
    )
    assert invalid.status_code == 422
    note = create(client, admin, link_url="/client/orders")
    url = f"/api/v1/admin/resources/{note['id']}"
    changed = client.patch(
        url, headers=token_for(admin), json={"audience": "worker", "title": "Updated guide"}
    )
    assert changed.status_code == 200
    assert client.get("/api/v1/client/resources", headers=token_for(customer)).json() == []
    assert (
        client.get("/api/v1/worker/resources", headers=token_for(worker)).json()[0]["title"]
        == "Updated guide"
    )
    assert client.delete(url, headers=token_for(admin)).status_code == 200
    assert client.get("/api/v1/worker/resources", headers=token_for(worker)).json() == []


def test_word_and_audio_files_are_accepted_with_their_own_size_limits(client, db, monkeypatch):
    admin = make_worker(db, role=UserRole.ADMIN)
    note = create(client, admin)
    monkeypatch.setattr(signing, "r2_configured", lambda: True)
    monkeypatch.setattr(
        signing, "_r2_client", lambda: SimpleNamespace(generate_presigned_url=lambda *a, **k: "signed")
    )

    def upload(name, mime, size):
        body = {"filename": name, "mime_type": mime, "size_bytes": size}
        return client.post(f"/api/v1/admin/resources/{note['id']}/upload", headers=token_for(admin), json=body).status_code

    assert upload("guide.doc", "application/msword", 10_000_000) == 200
    for name, mime in (("a.mp3", "audio/mpeg"), ("a.wav", "audio/wav"), ("a.m4a", "audio/mp4"), ("a.ogg", "audio/ogg")):
        assert upload(name, mime, 50_000_000) == 200
    assert upload("a.mp3", "audio/mpeg", 50_000_001) == 422
    assert upload("guide.doc", "application/msword", 10_000_001) == 422
    assert upload("a.mp3", "application/pdf", 100) == 400
