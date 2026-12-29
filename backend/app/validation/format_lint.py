"""Format linter — paginate segment text and flag Texas/Federal layout issues before submit."""

from __future__ import annotations

from collections.abc import Sequence
from dataclasses import dataclass
from typing import Any

from app.rules.loader import format_profile

# These stop a submission; anything else is a warning to look at.
BLOCKING = frozenset({
    "EMPTY", "EMPTY_SEGMENT", "SPEAKER_MISSING", "PAGE_LINE_COUNT", "BLANK_LINE", "ACTION_FORMAT", "ACTION_PLACEHOLDER",
    "SENSITIVE_SPAN", "TIMING_UNVERIFIED", "INVALID_TIMING",
})  # fmt: skip


@dataclass(frozen=True)
class LintIssue:
    code: str
    message: str
    segment_index: int | None = None
    page: int | None = None
    line: int | None = None


@dataclass(frozen=True)
class LintResult:
    ok: bool
    lines_per_page: int
    page_count: int
    line_count: int
    issues: list[LintIssue]

    def as_dict(self) -> dict[str, Any]:
        return {
            "ok": self.ok,
            "lines_per_page": self.lines_per_page,
            "page_count": self.page_count,
            "line_count": self.line_count,
            "issues": [
                {
                    "code": i.code,
                    "message": i.message,
                    "segment_index": i.segment_index,
                    "page": i.page,
                    "line": i.line,
                    "blocking": i.code in BLOCKING,
                }
                for i in self.issues
            ],
        }


def _wrap(text: str, width: int) -> list[str]:
    words = text.split()
    if not words:
        return [""]
    lines: list[str] = []
    current = words[0]
    for word in words[1:]:
        trial = f"{current} {word}"
        if len(trial) <= width:
            current = trial
        else:
            lines.append(current)
            current = word
    lines.append(current)
    return lines


def lint_segments(
    *,
    transcript_type: str,
    verbatim_mode: str,
    segments: Sequence[Any],
    speaker_name: dict[Any, str] | None = None,
    order: Any = None,
    glossary: Sequence[Any] = (),
) -> LintResult:
    profile = format_profile(transcript_type, verbatim_mode=verbatim_mode)
    width = int(profile["chars_per_line_max"])
    lines_per_page = int(profile["lines_per_page"])
    require_qa = bool(profile["q_a_markers"])
    issues: list[LintIssue] = []
    rendered: list[str] = []

    if not segments:
        issues.append(LintIssue("EMPTY", "Transcript has no segments to validate"))
        return LintResult(False, lines_per_page, 0, 0, issues)

    for seg in segments:
        text = (getattr(seg, "text", None) or "").strip()
        idx = int(getattr(seg, "segment_index", 0))
        if not text:
            issues.append(LintIssue("EMPTY_SEGMENT", f"Segment #{idx + 1} is empty", segment_index=idx))
            continue
        if profile["rules"].get("speech", {}).get("interruptions_as_dashes") and any(c in text for c in ("—", "–")):
            issues.append(LintIssue("INTERRUPTION_MARKER", f"Check interruption punctuation in segment #{idx + 1}; use -- for interrupted speech", idx))
        for term in glossary:
            spelling = getattr(term, "term", "")
            if spelling and spelling not in text and spelling.casefold() in text.casefold():
                issues.append(LintIssue("GLOSSARY_SPELLING", f"Review confirmed spelling '{spelling}' in segment #{idx + 1}", idx))
        if text.count("{{SENS:") != text.count("{{/SENS}}"):
            issues.append(LintIssue("SENSITIVE_SPAN", f"Check sensitive span markers in segment #{idx + 1}", idx))
        if getattr(seg, "timing_estimated", False):
            issues.append(LintIssue("TIMING_UNVERIFIED", f"Set audio boundaries in segment #{idx + 1}", idx))
        if getattr(seg, "end_ms", 0) < getattr(seg, "start_ms", 0):
            issues.append(LintIssue("INVALID_TIMING", f"Invalid timing in segment #{idx + 1}", idx))
        if getattr(seg, "segment_type", "dialogue") == "action":
            if not (text.startswith("(") and text.endswith(")") and len(text) > 2 and text[1].isupper()):
                issues.append(LintIssue("ACTION_FORMAT", f"Check action formatting in segment #{idx + 1}", idx))
            if any(p in text for p in ("[number]", "[time]")):
                issues.append(LintIssue("ACTION_PLACEHOLDER", f"Complete the action in segment #{idx + 1}", idx))
            rendered.extend(_wrap(text, width))
            continue
        if "{{SENS:" in text:
            from app.redaction import SPAN_PATTERN, TAG_PATTERN
            if any(not SPAN_PATTERN.match(text, m.start()) or not SPAN_PATTERN.match(text, m.start())[2].strip()
                   for m in TAG_PATTERN.finditer(text)):
                issues.append(LintIssue("SENSITIVE_SPAN", f"Complete sensitive spans in segment #{idx + 1}", idx))
        if len(text) > width * 40:
            issues.append(
                LintIssue(
                    "SEGMENT_TOO_LONG",
                    f"Segment #{idx + 1} is unusually long — split into smaller turns for readable pages",
                    segment_index=idx,
                )
            )
        sp_id = getattr(seg, "speaker_id", None)
        # A client's own transcript (proofreading orders) arrives without speaker records.
        if sp_id is None and getattr(seg, "source", "manual") != "client":
            issues.append(LintIssue("SPEAKER_MISSING", f"Choose the speaker for segment #{idx + 1}", idx))
        label = (speaker_name or {}).get(sp_id) if sp_id else None
        prefix = f"{label}: " if label else ""
        body = f"{prefix}{text}"
        if require_qa:
            # Soft check: court styles should eventually use Q./A.; warn only when text looks like dialogue without markers.
            lower = text.lower()
            if ("?" in text or lower.startswith(("mr.", "ms.", "the witness"))) and not (
                text.lstrip().startswith(("Q.", "A.", "Q ", "A "))
            ):
                issues.append(
                    LintIssue(
                        "QA_STYLE",
                        f"Segment #{idx + 1} may need Q./A. formatting for this transcript type",
                        segment_index=idx,
                    )
                )
        rendered.extend(_wrap(body, width))

    if order is not None:
        from app.documents.layout import paginate
        layout = paginate(order, segments, speaker_name or {})
        rendered = [line for page in layout["pages"] for line in page]
        lines_per_page = layout["lines_per_page"]
    # Paginate using the same renderer as the approved exports.
    pages = [rendered[i : i + lines_per_page] for i in range(0, len(rendered), lines_per_page)] or [[]]
    for p_i, page in enumerate(pages[:-1], start=1):
        if len(page) != lines_per_page:
            issues.append(
                LintIssue(
                    "PAGE_LINE_COUNT",
                    f"Page {p_i} has {len(page)} lines; full pages must have {lines_per_page}",
                    page=p_i,
                )
            )
        for blank_i, line in enumerate(page, start=1):
            if line.strip() == "":
                issues.append(
                    LintIssue(
                        "BLANK_LINE",
                        f"Blank line on page {p_i} line {blank_i} (not allowed on full transcription pages)",
                        page=p_i,
                        line=blank_i,
                    )
                )

    hard = [i for i in issues if i.code in BLOCKING]
    ok = len(hard) == 0 and len(rendered) > 0
    return LintResult(
        ok=ok,
        lines_per_page=lines_per_page,
        page_count=len(pages),
        line_count=len(rendered),
        issues=issues,
    )
