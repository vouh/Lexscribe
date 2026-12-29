"""The transcript template engine: every catalog version, and applying one to a finished transcript."""

import importlib.util
import re
from datetime import UTC, datetime
from io import BytesIO
from itertools import pairwise
from pathlib import Path
from types import SimpleNamespace

import pymupdf
import pytest
from docx import Document
from sqlalchemy import select

from app.documents import formal, formal_files, template_examples
from app.documents.formal import Turn, build, tidy
from app.models import ResourceNote
from app.models.enums import OrderStatus, UserRole
from app.models.production import DeliveryAttachment, DeliveryVersion
from app.models.transcription import Speaker, TranscriptSegment
from app.services import certification, delivery, stages
from tests.conftest import make_order, make_worker, token_for

COURT = [
    Turn("open court, defendant present", kind="action"),
    Turn("We're on the record in Cause No. CR-2024-0831.", "The Court"),
    Turn("Please state your name.", "Mr. Pruitt"),
    Turn("Raymond Soto, born {{SENS:DOB}}March 3rd, 1986{{/SENS}}.", "The Witness"),
    Turn("Is this Exhibit 1?", "Mr. Pruitt"),
    Turn("Yes, it is.", "The Witness"),
    Turn("Officer, was it dark?", "Ms. Whitfield"),
    Turn("It was.", "The Witness"),
    Turn("Objection.", "Mr. Pruitt"),
    Turn("Overruled.", "The Court"),
    Turn("Was the lamp repaired?", "Mr. Pruitt"),
    Turn("No.", "The Witness"),
]
DETAILS = {"cause_no": "CR-2024-0831", "plaintiff": "State of Texas", "defendant": "Marcus Ellison", "witness": "Raymond Soto",
           "sworn": True, "date": "2024-10-14", "title": "Motion to suppress", "signer_name": "Jordan Avery"}  # fmt: skip


def shown(page):
    out = []
    for row in page.rows:
        line = ""
        for col, text, _ in row:
            line = line.ljust(col) + text
        out.append(line)
    return out


def text_of(built, *kinds):
    return "\n".join(line for page in built["pages"] if not kinds or page.kind in kinds for line in shown(page))


def flat(text):
    return re.sub(r"\s+", " ", text)


@pytest.mark.parametrize(
    ("version", "kinds"),
    {
        "V1": "title appearances index body certificate reference", "V2": "title appearances index body certificate reference",
        "V3": "title appearances index body reference", "V4": "title appearances index body signature certificate reference",
        "V5": "title appearances index body signature certificate reference", "V6": "title appearances index body signature reference",
        "V7": "title appearances body reference", "V8": "title index body certificate reference",
        "V9": "plain reference", "V10": "plain reference",
    }.items(),
)  # fmt: skip
def test_each_version_has_its_mandatory_pages(version, kinds):
    built = build(COURT, version, DETAILS)
    assert " ".join(dict.fromkeys(p.kind for p in built["pages"])) == kinds
    assert [p.number for p in built["pages"]] == list(range(1, len(built["pages"]) + 1))
    for page in built["pages"]:
        if page.numbered:
            assert len(page.rows) <= 25 and page.ruled == (version != "V8")
            assert all(len(line) <= formal.COURT_WIDTH for line in shown(page))


def test_court_page_has_questions_examinations_and_a_true_index():
    built = build(COURT, "V1", DETAILS)
    body = text_of(built, "body")
    assert "     Q.   Please state your name." in body and "     A.   Yes, it is." in body
    assert re.findall(r"(\S*EXAMINATION|DIRECT|REDIRECT)", body) and body.index("DIRECT EXAMINATION") < body.index("CROSS-EXAMINATION") < body.index("REDIRECT EXAMINATION")
    assert "MR. PRUITT: Objection." in body and "having been first duly sworn" in body
    index = text_of(built, "index")
    first_body = next(p.number for p in built["pages"] if p.kind == "body")
    certificate = next(p.number for p in built["pages"] if p.kind == "certificate")
    assert re.search(rf"Exhibit 1 \.+ +{first_body}\b", index) and re.search(rf"Reporter's Certificate \.+ +{certificate}\b", index)
    # Federal pages print Q and A without a period.
    assert "     Q    Please state your name." in text_of(build(COURT, "V8", DETAILS), "body")
    # The oath line is only printed when the admin says so.
    assert "duly sworn" not in text_of(build(COURT, "V1", {**DETAILS, "sworn": False}), "body")


def test_nothing_is_invented_and_no_word_is_lost():
    built = build(COURT, "V2", {})
    title = text_of(built, "title")
    assert formal.BLANK in title and {"cause_no", "judge", "date", "signer_name"} <= set(built["missing"])
    words = [Turn(f"word{n} " * 40 + "averyveryverylong" * 6, "Mr. Pruitt" if n % 2 else "The Court") for n in range(30)]
    for version in ("V1", "V8", "V9"):
        joined = re.sub(r"\s", "", text_of(build(words, version, {}, headings=False), "body", "plain"))
        for turn in words:
            assert re.sub(r"\s", "", turn.text) in joined


def test_redacted_copy_and_initials_hide_the_value_everywhere():
    details = {**DETAILS, "title": "Hearing about March 3rd, 1986"}
    original, copy = build(COURT, "V1", details), build(COURT, "V1", details, redacted=True)
    assert "March 3rd, 1986" in text_of(original) and "March" not in text_of(copy) and "1986" not in text_of(copy)
    assert original["sensitive_index"] == copy["sensitive_index"] and len(original["pages"]) == len(copy["pages"])
    entry = original["sensitive_index"][0]
    assert "March" in shown(original["pages"][entry["page"] - 1])[entry["line"] - 1]
    named = build([Turn("My daughter Amara Otieno.", "Grace Otieno")], "V3", {"witness": "Amara Otieno"}, identities={"Amara Otieno": "A.O."})
    assert "Amara" not in text_of(named) and "A.O." in text_of(named)


def test_clean_verbatim_tidies_without_changing_numbers():
    assert tidy("Okay, um, it was, it was a mess, you know?") == "Okay, it was a mess."
    assert tidy("Nobody, nobody picked up. Uh, right, right.") == "Nobody picked up. Right."
    for same in ("Call 5, 5, 5.", "Call five, five, nine.", "Uh-huh.", "He had had enough.", "The umbrella."):
        assert tidy(same) == same
    assert "um," in text_of(build([Turn("So, um, yes.", "A")], "V9"))


def test_timestamps_and_volumes():
    turns = [Turn("Hello there.", "The Court", ms=5000), Turn("Again.", "The Court", ms=70000), Turn("Hi.", "Mr. Hale", ms=80000)]
    assert text_of(build(turns, "V1", {}, stamps="speaker_change"), "body").count("[00:") == 2
    assert text_of(build(turns, "V1", {}, stamps="periodic", interval=60), "body").count("[00:") == 2
    assert re.search(r"\[00:00:05\]  The Court:", text_of(build(turns, "V9", {}, stamps="speaker_change")))
    long = build(COURT * 12, "V4", DETAILS, volume_pages=3)
    parts = long["volumes"]
    assert len(parts) > 2 and all(b["first_page"] == a["last_page"] + 1 for a, b in pairwise(parts))
    assert [any(p.kind == "signature" for p in part["pages"]) for part in parts] == [False] * (len(parts) - 1) + [True]
    assert f"VOLUME 2 OF {len(parts)}" in text_of({"pages": parts[1]["pages"]}, "title")


def test_every_letter_can_be_copied_from_the_pdf():
    line = "ABCDEFGHIJKLMNOPQRSTUVWXYZ abcdefghijklmnopqrstuvwxyz 0123456789 -- $&@#%'()/;:,.?! “quoted” it’s — José §12"
    pages = build([Turn(line, "A")], "V9")["pages"]
    with pymupdf.open(stream=formal_files.to_pdf(pages), filetype="pdf") as pdf:
        assert line in flat(pdf[0].get_text())


def test_pdf_and_word_match_and_can_be_searched():
    pages = build(COURT, "V1", DETAILS)["pages"]
    with pymupdf.open(stream=formal_files.to_pdf(pages), filetype="pdf") as pdf:
        assert len(pdf) == len(pages) and pdf[0].search_for("CR-2024-0831")
    document = Document(BytesIO(formal_files.to_docx(pages)))
    table = document.tables[0]
    body = next(p for p in pages if p.numbered)
    assert [p.text.rstrip() for p in table.cell(0, 1).paragraphs][: len(body.rows)] == [line.rstrip() for line in shown(body)]
    # An uploaded transcript is read back to the same words, without its old front and end pages.
    for kind, data in (("docx", formal_files.to_docx(pages)), ("pdf", formal_files.to_pdf(pages))):
        turns, left_out = formal_files.read_turns(kind, data)
        assert "REPORTER'S RECORD" in left_out and any("hereby certify" in line for line in left_out), kind
        said = flat(" ".join(t.text for t in turns))
        assert "We're on the record in Cause No. CR-2024-0831." in said and "Was the lamp repaired?" in said, kind
        assert [t.role for t in turns if t.role] == list("QAQAQAQA"), kind


# ---- Applying one ----


def finished(db, **fields):
    admin = make_worker(db, role=UserRole.SUPER_ADMIN)
    order = make_order(db, status=OrderStatus.DELIVERED, matter_name="Alubone v. Rivergate", **fields)
    voices = {n: Speaker(order_id=order.id, label=str(i), display_name=n) for i, n in enumerate(("MR. HALE", "THE WITNESS"))}
    db.add_all(voices.values())
    db.flush()
    lines = [("MR. HALE", "Is this Exhibit 1?"), ("THE WITNESS", "Yes. My number is {{SENS:SSN}}123-45-6789{{/SENS}}.")]
    db.add_all(TranscriptSegment(order_id=order.id, segment_index=i, start_ms=i * 4000, end_ms=i * 4000 + 3000, speaker_id=voices[w].id, text=t)
               for i, (w, t) in enumerate(lines))  # fmt: skip
    version = DeliveryVersion(order_id=order.id, version=1, source_hash="a" * 64, pdf=b"%PDF-old", docx=b"PKold", approved_by=admin.id,
                              artifacts={"pdf": "x", "docx": "y"}, snapshot={"transcript": [
                                  {"start_ms": 0, "speaker": "MR. HALE", "text": "Is this Exhibit 1?"},
                                  {"start_ms": 4000, "speaker": "THE WITNESS", "text": "Yes. My number is 123-45-6789."}]})  # fmt: skip
    db.add(version)
    db.commit()
    return admin, order, version


def call(client, user, method, path, body=None, expect=200):
    reply = client.request(method, "/api/v1" + path, json=body, headers=token_for(user))
    assert reply.status_code == expect, reply.text
    return reply.json()


def versions(db, order):
    db.expire_all()
    return list(db.scalars(select(DeliveryVersion).where(DeliveryVersion.order_id == order.id).order_by(DeliveryVersion.version)))


def pdf_text(data):
    with pymupdf.open(stream=data, filetype="pdf") as pdf:
        return "\n".join(page.get_text() for page in pdf)


def test_apply_saves_a_new_version_and_keeps_the_old_one(client, db):
    admin, order, old = finished(db, proceeding_type="deposition")
    db.add(DeliveryAttachment(delivery_id=old.id, name="exhibit.pdf", size_bytes=3, checksum="c", data=b"abc", added_by=admin.id))
    db.commit()
    path = f"/admin/orders/{order.id}/format"
    state = call(client, admin, "GET", path)
    assert state["recommended"] == "V6" and state["applied"] is None and len(state["templates"]) == 10
    details = state["settings"]["details"]
    assert (details["plaintiff"], details["defendant"], details["exhibits"]) == ("Alubone", "Rivergate", "1 =")
    body = {**state["settings"], "version": "V6", "details": {**details, "cause_no": "2024-CV-55120", "witness": "Grace Otieno"}}
    preview = call(client, admin, "POST", path + "/preview", body)
    assert preview["pages"][0]["image"].startswith("data:image/png") and "Judge" not in preview["missing"]
    assert len(versions(db, order)) == 1  # looking changes nothing
    assert call(client, admin, "POST", path, body, 201)["version"] == 2
    first, second = versions(db, order)
    assert first.pdf == b"%PDF-old" and second.pushed_at is None and second.artifacts["template"] == "V6"
    text = pdf_text(second.pdf)
    assert "2024-CV-55120" in text and "ORAL DEPOSITION OF" in text and "123-45-6789" in text
    assert db.scalar(select(DeliveryAttachment.name).where(DeliveryAttachment.delivery_id == second.id)) == "exhibit.pdf"
    # Trying another one before pushing replaces it, and starts from what was typed before.
    again = call(client, admin, "GET", path)
    assert again["applied"] == "V6" and again["settings"]["details"]["cause_no"] == "2024-CV-55120"
    assert call(client, admin, "POST", path, {**body, "version": "V9"}, 201)["version"] == 2
    assert len(versions(db, order)) == 2 and "TRANSCRIPT" in pdf_text(versions(db, order)[1].pdf)
    detail = call(client, admin, "GET", f"/admin/orders/{order.id}")
    assert [d["template"] for d in detail["deliveries"]] == ["V9", None]


def test_a_corrected_transcript_keeps_its_template(client, db, monkeypatch):
    admin, order, _ = finished(db)
    call(client, admin, "POST", f"/admin/orders/{order.id}/format", {"version": "V10"}, 201)
    segment = db.scalar(select(TranscriptSegment).where(TranscriptSegment.order_id == order.id, TranscriptSegment.segment_index == 0))
    segment.text = "Um, is this Exhibit 2?"
    db.commit()
    # Release checks have their own tests. This starts from a transcript that has passed them.
    segments = list(db.scalars(select(TranscriptSegment).where(TranscriptSegment.order_id == order.id).order_by(TranscriptSegment.segment_index)))
    speakers = {s.id: s.display_name for s in db.scalars(select(Speaker).where(Speaker.order_id == order.id))}
    passed = segments, speakers, SimpleNamespace(as_dict=dict)
    monkeypatch.setattr(delivery, "validate_for_release", lambda *_: passed)
    made = delivery._typeset(db, admin, order)
    assert made["snapshot"]["format"]["version"] == "V10" and made["snapshot"]["transcript"][0]["text"] == "Is this Exhibit 2?"
    assert "Is this Exhibit 2?" in flat(pdf_text(made["files"]["pdf"]))


def test_a_certified_order_shows_only_the_signed_certificate(client, db, monkeypatch):
    admin, order, _ = finished(db, certification_required=True)
    path = f"/admin/orders/{order.id}/format"
    assert "certificate" in call(client, admin, "POST", path, {"version": "V2"}, 409)["detail"].lower()
    monkeypatch.setattr(certification, "lines", lambda *_: ["Approved wording.", "", "Dana Signer"])
    call(client, admin, "POST", path, {"version": "V2"}, 201)
    text = flat(pdf_text(versions(db, order)[1].pdf))
    assert "Approved wording. Dana Signer" in text and "CERTIFICATION OF TRANSCRIBER" not in text and "Certification of Transcriber ." in text
    assert "cannot be certified" in call(client, admin, "POST", path, {"version": "V9"}, 409)["detail"]


def test_client_keeps_the_earlier_copy_until_the_new_one_is_pushed(client, db):

    admin, order, old = finished(db)
    old.pushed_at = datetime.now(UTC)
    db.commit()
    assert stages.client_can_open(db, order)
    call(client, admin, "POST", f"/admin/orders/{order.id}/format", {"version": "V3"}, 201)
    db.refresh(order)
    assert stages.waiting_to_push(db, order) and stages.client_can_open(db, order)
    order.client_download = "off"
    assert not stages.client_can_open(db, order)


def test_redacted_copy_is_redone_and_changed_words_are_not_used(client, db):
    admin, order, old = finished(db)
    old.redacted_pdf, old.redacted_docx = b"%PDF-red", b"PKred"
    db.commit()
    path = f"/admin/orders/{order.id}/format"
    call(client, admin, "POST", path, {"version": "V3"}, 201)
    made = versions(db, order)[1]
    assert "123-45-6789" in pdf_text(made.pdf) and "6789" not in pdf_text(made.redacted_pdf)
    segment = db.scalar(select(TranscriptSegment).where(TranscriptSegment.order_id == order.id))
    segment.text = "Something nobody approved?"
    db.commit()
    assert "redacted" in call(client, admin, "POST", path, {"version": "V3"}, 409)["detail"].lower()
    old = versions(db, order)[0]
    old.redacted_pdf = old.redacted_docx = None
    db.commit()
    call(client, admin, "POST", path, {"version": "V3"}, 201)
    text = pdf_text(versions(db, order)[1].pdf)
    assert "nobody approved" not in text and "Exhibit 1" in text


def test_uploaded_document_can_be_formatted_and_a_scan_is_refused(client, db):
    admin, order, version = finished(db)
    document = Document()
    for line in ("Client interview", "JANE DOE: How are you?", "GUEST: Fine, thanks.", "And you?"):
        document.add_paragraph(line)
    out = BytesIO()
    document.save(out)
    version.docx, version.snapshot = out.getvalue(), {"document_work": True, "transcript": []}
    db.commit()
    path = f"/admin/orders/{order.id}/format"
    state = call(client, admin, "GET", path)
    assert state["speakers"] == ["JANE DOE", "GUEST"] and state["left_out"] == ["Client interview"]
    call(client, admin, "POST", path, {"version": "V3"}, 201)
    assert "JANE DOE: How are you?" in flat(pdf_text(versions(db, order)[1].pdf))
    with pymupdf.open() as blank:
        blank.new_page()
        version = versions(db, order)[0]
        version.docx, version.pdf = None, blank.tobytes()
    db.commit()
    assert "no readable text" in call(client, admin, "GET", path, expect=400)["detail"]


def test_who_may_apply_and_what_is_refused(client, db):
    admin, order, _ = finished(db)
    path = f"/admin/orders/{order.id}/format"
    worker = make_worker(db)
    assert client.get("/api/v1" + path, headers=token_for(worker)).status_code == 403
    assert client.post("/api/v1" + path, json={"version": "V1"}, headers=token_for(worker)).status_code == 403
    call(client, admin, "POST", path, {"version": "V11"}, 422)
    empty = make_order(db)
    db.commit()
    assert "Approve" in call(client, admin, "GET", f"/admin/orders/{empty.id}/format", expect=409)["detail"]
    order.case_type = "juvenile"
    db.commit()
    assert "protected names" in call(client, admin, "POST", path, {"version": "V1"}, 409)["detail"]


# ---- The example templates in Resources ----


def test_template_examples_are_ordinary_resources(client, db):
    path = next((Path(__file__).parents[1] / "alembic/versions").glob("*_transcript_template_resources.py"))
    spec = importlib.util.spec_from_file_location("template_resources", path)
    migration = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(migration)
    assert {key for key, _, _ in migration.ROWS} == set(template_examples._PAGES)
    for n, (key, title, body) in enumerate(migration.ROWS):
        db.add(ResourceNote(title=title, body=body, category="transcript templates", sort_order=n, audience="worker", is_published=True,
                            attachment_key=f"builtin/{key}", attachment_name=f"{title}.pdf", attachment_mime="application/pdf", attachment_status="clean"))  # fmt: skip
    db.commit()
    worker, admin = make_worker(db), make_worker(db, role=UserRole.SUPER_ADMIN)
    listed = call(client, worker, "GET", "/worker/resources")
    assert len(listed) == 14
    first = listed[0]["id"]
    opened = client.get(f"/api/v1/worker/resources/{first}/view", headers=token_for(worker))
    assert opened.status_code == 200 and "REPORTER" in pdf_text(opened.content)
    assert call(client, worker, "GET", f"/worker/resources/{first}/file")["url"].endswith("/view?download=true")
    call(client, admin, "PATCH", f"/admin/resources/{listed[1]['id']}", {"is_published": False})
    call(client, admin, "DELETE", f"/admin/resources/{first}")
    assert len(call(client, worker, "GET", "/worker/resources")) == 12
    assert client.get(f"/api/v1/worker/resources/{first}/view", headers=token_for(worker)).status_code == 404
    assert client.get(f"/api/v1/worker/resources/{listed[1]['id']}/view", headers=token_for(worker)).status_code == 404
