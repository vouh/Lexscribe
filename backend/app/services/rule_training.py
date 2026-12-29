"""Generate a reviewable onboarding bank from the editor's versioned format rules."""

import hashlib
import json
from decimal import Decimal

from sqlalchemy import select

from app import audit
from app.documents.actions import ACTION_PHRASES
from app.models.assessments import McqAssessmentSet, McqQuestion
from app.rules.loader import load_spec


def create_bank(db, admin):
    specs = [load_spec(kind) for kind in ("texas_ufm", "federal", "plain_verbatim")]
    digest = hashlib.sha256(json.dumps([specs, ACTION_PHRASES], sort_keys=True).encode()).hexdigest()
    title = f"Format onboarding · rules {digest[:12]}"
    existing = db.scalar(select(McqAssessmentSet).where(McqAssessmentSet.title == title))
    if existing:
        return {"id": str(existing.id), "created": False}
    instructions, questions = [], []
    for spec in specs:
        rules, label = spec["rules"], spec["label"]
        page, speech = rules["page"], rules["speech"]
        instructions.extend([f"{label} · version {spec['version']}", *rules["worker_guidance"]])
        if speech.get("q_a_markers"):
            layout = f"{page['lines_per_page']} numbered lines, " + (
                "with a ruled box" if page.get("format_box_required") else "without a ruled box"
            )
        else:
            layout = "Named speakers with no line numbers or ruled box"
        questions.append(
            (
                f"{label}: which body-page layout applies?",
                layout,
                ["No speaker labels", "A freely formatted paragraph", "One numbered line per speaker"],
            )
        )
        questions.append(
            (
                f"{label}: may the expert clean the testimony?",
                "Only if the order requests clean verbatim"
                if speech.get("allow_clean_verbatim")
                else "No. Preserve true verbatim testimony",
                [
                    "Always correct the speaker's grammar",
                    "Summarize long answers",
                    "Delete repetitions in every job",
                ],
            )
        )
        questions.append(
            (
                f"{label}: what determines the template?",
                "The order's approved intake and versioned format rules",
                [
                    "The expert's preferred word processor",
                    "A template from another client's case",
                    "Whatever fits on the screen",
                ],
            )
        )
    questions.append(
        (
            "What should happen to sensitive words in a transcript?",
            "Tag the selected span, retain the original, and obtain approval for the derived redaction",
            [
                "Delete the words from the original",
                "Skip the sensitive-data index",
                "Send unprotected material by email",
            ],
        )
    )
    instructions.extend(
        [
            "Controlled actions",
            *(f"{key}: {value}" for key, value in ACTION_PHRASES.items() if value),
            "Tag, do not delete. Keep the original. A clean index is an affirmative result.",
        ]
    )
    bank = McqAssessmentSet(
        title=title,
        category="onboarding",
        description=f"Rules snapshot {digest}",
        instructions="\n".join(instructions),
        passing_score_pct=Decimal(90),
        is_active=False,
        is_timed=False,
        allow_retakes=True,
        max_attempts=3,
        created_by=admin.id,
    )
    db.add(bank)
    db.flush()
    for index, (prompt, answer, distractors) in enumerate(questions):
        answers = list(distractors)
        correct = index % 4
        answers.insert(correct, answer)
        db.add(
            McqQuestion(
                assessment_set_id=bank.id,
                prompt=prompt,
                sort_order=index,
                marks=Decimal(10),
                options=[{"key": chr(65 + i), "label": label} for i, label in enumerate(answers)],
                correct_option_key=chr(65 + correct),
            )
        )
    audit.record(
        db,
        actor_id=admin.id,
        action="assessment.generated_from_rules",
        entity_type="assessment_set",
        entity_id=bank.id,
        meta={"rules_hash": digest},
    )
    db.commit()
    return {"id": str(bank.id), "created": True}
