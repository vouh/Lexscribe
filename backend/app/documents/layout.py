"""Shared pagination for preview and unsigned reference exports."""

import re
import textwrap
from html import escape

from app.rules.templates import resolve_template

_OPEN = re.compile(r"\{\{SENS:([A-Z_]+)\}\}")
_SPAN = re.compile(r"\{\{SENS:([A-Z_]+)\}\}([\s\S]*?)\{\{/SENS\}\}")


def display_text(text, *, redacted=False, identities=None, clean=False):
    if redacted:
        text = _SPAN.sub(lambda m: f"[REDACTED:{m[1]}]", text)
        text = re.sub(r"\{\{SENS:([A-Z_]+)\}\}(\S*)", lambda m: f"[REDACTED:{m[1]}]", text)
    else:
        text = _OPEN.sub("", text).replace("{{/SENS}}", "")
    for name, initials in sorted((identities or {}).items(), key=lambda p: -len(p[0])):
        if name:
            text = re.sub(r"(?<!\w)" + re.escape(name) + r"(?!\w)", lambda _: initials, text, flags=re.I)
    if clean:
        text = re.sub(r"\b(?:um+|uh+)\b[, ]*", "", text, flags=re.I)
    return text.strip()


def paginate(order, segments, speakers, glossary=(), *, timestamps=None, redacted=False):
    template = resolve_template(order, strict=True)
    options = template["options"]
    base = template["base"]
    numbered = template["numbered"]
    mode = template["timestamp_mode"] if timestamps is not False else "off"
    if timestamps is True and mode == "off":
        mode = "speaker_change"
    interval = template["timestamp_interval_seconds"] * 1000
    identities = order.protected_identities if template["initials_required"] else {}
    private_values = {}
    if redacted:
        for seg in segments:
            for match in _SPAN.finditer(seg.text or ""):
                if match[2]:
                    private_values[match[2]] = f"[REDACTED:{match[1]}]"
            for match in re.finditer(r"\{\{SENS:([A-Z_]+)\}\}(\S+)", _SPAN.sub("", seg.text or "")):
                private_values[match[2]] = f"[REDACTED:{match[1]}]"

    def private(text):
        for value, replacement in sorted(private_values.items(), key=lambda p: -len(p[0])):
            text = text.replace(value, replacement)
        return display_text(text, identities=identities)
    clean = base == "B5" and template["verbatim_mode"] == "clean"
    margin = options.get("margin_inches", .8)
    width = min(63 if numbered else 90, int((612 - 2 * margin * 72 - 32) / 6.6))
    lines_per_page = 25 if numbered else min(40, int((792 - 2 * margin * 72 - 30) / 15))
    lines, index = [], []
    last_speaker, last_time = object(), None
    for seg in segments:
        raw = seg.text or ""
        text = display_text(raw, redacted=redacted, identities=identities, clean=clean)
        if not text:
            continue
        action = seg.segment_type == "action"
        label = speakers.get(seg.speaker_id) if not action else None
        if label:
            label = private(label)
        prefix = ""
        if not action and (mode == "speaker_change" and seg.speaker_id != last_speaker
                           or mode == "periodic" and (last_time is None or seg.start_ms - last_time >= interval)):
            h, rem = divmod(seg.start_ms // 1000, 3600)
            m, s = divmod(rem, 60)
            prefix = f"[{h:02}:{m:02}:{s:02}] "
            last_time = seg.start_ms
        if action:
            from app.documents.actions import action_text
            body = "    " + action_text(text)
        elif numbered and seg.dialogue_role in {"Q", "A"}:
            body = prefix + f"    {seg.dialogue_role}.    " + text
        elif numbered and re.match(r"^[QA]\.\s", text):
            body = prefix + text
        else:
            body = prefix + (f"{label}: " if label else "") + text
        wrapped = textwrap.wrap(body, width=width, subsequent_indent="    " if action else "",
                                break_long_words=False, break_on_hyphens=False) or [""]
        start_line = len(lines)
        lines.extend(wrapped)
        # Find the displayed prefix before each sensitive marker to locate its line.
        for match in _OPEN.finditer(raw):
            raw_before = raw[:match.start()]
            before = display_text(raw_before, redacted=redacted, identities=identities, clean=clean)
            pos = max(0, body.find(text)) + len(before) + (1 if before and raw_before.endswith(" ") else 0)
            cursor = 0
            line_offset = 0
            for i, line in enumerate(wrapped):
                part = line.strip()
                start = body.find(part, cursor)
                if start < 0:
                    start = cursor
                if start + len(part) > pos or i == len(wrapped) - 1:
                    line_offset = i
                    break
                cursor = start + len(part)
            absolute = start_line + line_offset
            index.append({"category": match[1], "segment_id": str(seg.id),
                          "page": absolute // lines_per_page + 1, "line": absolute % lines_per_page + 1})
        if not action:
            last_speaker = seg.speaker_id
    pages = [lines[i:i + lines_per_page] for i in range(0, len(lines), lines_per_page)] or [[]]
    title = private(options.get("caption") or order.matter_name or order.reference)
    title_lines = [title, order.reference, template["label"], "UNOFFICIAL / REFERENCE COPY"]
    if base == "B3":
        title_lines.extend(["Claim: " + order.reference, private(options.get("parties") or "Parties not recorded")])
    if base == "B5":
        title_lines = [title, private(options.get("recording_date") or "Date not recorded"),
                       private(options.get("parties") or ", ".join(v for v in speakers.values() if v))]
    front = [{"title": "Title", "lines": title_lines}]
    if base in {"B1", "B2", "B3", "B4"} and options.get("include_appearances", True):
        front.append({"title": "Appearances", "lines": sorted(set(
            private(v) for v in speakers.values() if v
        )) or ["None recorded"]})
    if base == "B2":
        front.append({"title": "Stipulations", "lines": [private(options.get("stipulations") or "No stipulations recorded.")]})
    if base in {"B1", "B2", "B4"} and options.get("include_index", True):
        front.append({"title": "Index", "lines": [f"Transcript body · pages 1–{len(pages)}"]})
    if base == "B2":
        back = [{"title": "Changes and signature", "lines": ["Changes: __________________", "Signature: __________________"]}]
    else:
        back = []
    back.extend([
        {"title": "Matter glossary", "lines": [
            private(f"{g.term}: {g.expansion or ''}") for g in glossary
        ] or ["None recorded"]},
        {"title": "Sensitive-data index", "lines": [
            f"{e['category']} — page {e['page']}, line {e['line']}" for e in index
        ] or ["None found"]},
    ])
    return {"template": template, "pages": pages, "lines_per_page": lines_per_page,
            "front": front, "back": back, "sensitive_index": index}


def layout_html(layout, reference):
    template = layout["template"]
    sections = []
    def matter_page(section):
        sections.append("<section class='page'><h2>" + escape(section["title"]) + "</h2>" +
                        "".join("<p>" + escape(str(line)) + "</p>" for line in section["lines"]) + "</section>")
    for section in layout["front"]:
        matter_page(section)
    for n, page in enumerate(layout["pages"], 1):
        rows = []
        for i in range(layout["lines_per_page"] if template["numbered"] else len(page)):
            line = escape(page[i]) if i < len(page) else ""
            number = f"<span class='ln'>{i + 1}</span>" if template["numbered"] else ""
            rows.append(f"<div class='line'>{number}<span>{line}</span></div>")
        box = " ruled" if template["ruled"] else ""
        sections.append(f"<section class='page'><header>{escape(reference)} · p.{n}</header>"
                        f"<div class='body{box}'>{''.join(rows)}</div></section>")
    for section in layout["back"]:
        matter_page(section)
    font = {"courier_new": "'Courier New',monospace", "times_new_roman": "'Times New Roman',serif",
            "arial": "Arial,sans-serif"}[template["options"].get("font", "courier_new")]
    margin = template["options"].get("margin_inches", .8)
    style = f"<style>body{{font-family:{font}}}.page{{padding:{margin}in}}</style>" + """<style>body{background:#eef1f6;color:#111827}
    .page{background:white;width:8.5in;min-height:11in;box-sizing:border-box;margin:12px auto}
    .line{display:flex;gap:1em;white-space:pre-wrap;line-height:1.9;font-size:12px}
    .ln{width:2em;color:#64748b;text-align:right}.ruled{border:1px solid #64748b}
    header{font-size:12px;margin-bottom:1em}</style>"""
    return f"<!doctype html><html><head><meta charset='utf-8'>{style}</head><body>{''.join(sections)}</body></html>"
