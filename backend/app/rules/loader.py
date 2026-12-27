"""Load versioned transcript rule specs from JSON."""

from __future__ import annotations

import json
from functools import lru_cache
from pathlib import Path
from typing import Any

from app.models.enums import TranscriptType

_SPECS = Path(__file__).resolve().parent / "specs"


@lru_cache(maxsize=8)
def load_spec(transcript_type: str | TranscriptType) -> dict[str, Any]:
    key = str(getattr(transcript_type, "value", transcript_type))
    path = _SPECS / f"{key}.json"
    if not path.is_file():
        raise FileNotFoundError(f"No rule spec for transcript type {key}")
    return json.loads(path.read_text(encoding="utf-8"))


def format_profile(transcript_type: str | TranscriptType, *, verbatim_mode: str | None = None) -> dict[str, Any]:
    """Worker-facing profile: guidance + page rules for the open task."""
    spec = load_spec(transcript_type)
    rules = spec.get("rules") or {}
    guidance = list(rules.get("worker_guidance") or [])
    mode = (verbatim_mode or spec.get("verbatim_default") or "true").lower()
    if mode == "clean":
        guidance = [
            "Verbatim mode for this order: CLEAN — remove um/uh/false starts; keep meaning.",
            *guidance,
        ]
    else:
        guidance = [
            "Verbatim mode for this order: TRUE — preserve fillers and false starts as spoken.",
            *guidance,
        ]
    page = rules.get("page") or {}
    from app.documents.actions import ACTION_PHRASES
    return {
        "transcript_type": spec.get("transcript_type"),
        "version": spec.get("version"),
        "label": spec.get("label"),
        "source": spec.get("source"),
        "verbatim_mode": mode,
        "lines_per_page": int(page.get("lines_per_page") or 25),
        "chars_per_line_min": int(page.get("chars_per_line_min") or 56),
        "chars_per_line_max": int(page.get("chars_per_line_max") or 63),
        "q_a_markers": bool((rules.get("speech") or {}).get("q_a_markers")),
        "guidance": guidance,
        "rules": rules,
        "actions": dict(ACTION_PHRASES),
        "snippets": [{"label": key.replace("_", " ").title(), "text": value} for key, value in ACTION_PHRASES.items() if value]
                    + [{"label": "Interruption", "text": " -- "}, {"label": "Inaudible", "text": "(Inaudible.)"},
                       {"label": "Crosstalk", "text": "(Simultaneous speakers.)"}],
    }
