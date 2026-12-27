"""Public fictional, redacted and visibly marked format samples."""

import uuid
from types import SimpleNamespace as N

from app.core.errors import NotFound
from app.documents.export import export_pdf
from app.documents.layout import paginate


def sample_pdf(format):
    mapping = {"texas-ufm": "texas_ufm", "federal": "federal", "plain-verbatim": "plain_verbatim"}
    if format not in mapping:
        raise NotFound("Sample format not found")
    kind = mapping[format]
    order = N(
        transcript_type=kind,
        proceeding_type="non_court" if kind == "plain_verbatim" else "hearing",
        verbatim_mode="true",
        timestamp_mode="speaker_change" if kind == "plain_verbatim" else "off",
        timestamps_required=kind == "plain_verbatim",
        timestamp_interval_seconds=60,
        template_version=1,
        case_type="civil",
        protect_identities=False,
        protected_identities=None,
        template_options={"include_index": False, "include_appearances": False},
        matter_name="Fictional transcript sample",
        reference="SAMPLE",
    )
    lines = [
        ("Q", "Please state your role for the record."),
        ("A", "I am the project coordinator."),
        ("Q", "What is the example account number?"),
        ("A", "The fictional number is {{SENS:FINANCIAL}}12345678{{/SENS}}."),
        ("Q", "Thank you. This is a fictional format illustration."),
    ]
    segments = [
        N(
            id=uuid.uuid4(),
            segment_index=i,
            start_ms=i * 4000,
            end_ms=(i + 1) * 4000,
            speaker_id="questioner" if role == "Q" else "respondent",
            text=text,
            segment_type="dialogue",
            dialogue_role=role,
        )
        for i, (role, text) in enumerate(lines)
    ]
    layout = paginate(
        order, segments, {"questioner": "INTERVIEWER", "respondent": "COORDINATOR"}, redacted=True
    )
    import pymupdf

    with pymupdf.open(stream=export_pdf(layout, "SAMPLE"), filetype="pdf") as pdf:
        for page in pdf:
            page.insert_text(
                (70, 755), "SAMPLE - FICTIONAL - NOT FOR FILING", fontsize=15, color=(0.65, 0.15, 0.15)
            )
        return pdf.tobytes()
