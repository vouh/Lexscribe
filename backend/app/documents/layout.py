"""Shared pagination for preview and unsigned reference exports."""

import re
import textwrap
from html import escape

from app.rules.templates import resolve_template

_OPEN = re.compile(r"\{\{SENS:([A-Z_]+)\}\}")
_SPAN = re.compile(r"\{\{SENS:([A-Z_]+)\}\}([\s\S]*?)\{\{/SENS\}\}")


def mask_value(text):
    """Character-for-character masking of the explicitly selected span."""
    return "".join(c if c.isspace() else "X" for c in text)


def display_text(text, *, redacted=False, identities=None, clean=False):
    if redacted:
        text = _SPAN.sub(lambda m: mask_value(m[2]), text)
        text = re.sub(r"\{\{SENS:([A-Z_]+)\}\}(\S*)", lambda m: mask_value(m[2]), text)
    else:
        text = _OPEN.sub("", text).replace("{{/SENS}}", "")
    for name, initials in sorted((identities or {}).items(), key=lambda p: -len(p[0])):
        if name:
            text = re.sub(r"(?<!\w)" + re.escape(name) + r"(?!\w)", lambda _, value=initials: value, text, flags=re.IGNORECASE)
    if clean:
        text = re.sub(r"\b(?:um+|uh+)\b[, ]*", "", text, flags=re.IGNORECASE)
    return text.strip()


def paginate(order, segments, speakers, glossary=(), *, timestamps=None, redacted=False):
    template = resolve_template(order, strict=True)
    from app.rules.loader import format_profile
    profile = format_profile(order.transcript_type, verbatim_mode=str(order.verbatim_mode))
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
                    private_values[match[2]] = mask_value(match[2])
            for match in re.finditer(r"\{\{SENS:([A-Z_]+)\}\}(\S+)", _SPAN.sub("", seg.text or "")):
                private_values[match[2]] = mask_value(match[2])

    def private(text):
        for value, replacement in sorted(private_values.items(), key=lambda p: -len(p[0])):
            text = text.replace(value, replacement)
        return display_text(text, identities=identities)
    clean = base == "B5" and template["verbatim_mode"] == "clean"
    margin = options.get("margin_inches", .8)
    page_rules = profile["rules"]["page"]
    font_size = page_rules.get("font_size_pt", 12 if numbered else 11)
    line_height = page_rules.get("line_height_pt", 24 if numbered else 15)
    width = min(profile["chars_per_line_max"], int((612 - 2 * margin * 72 - 32) / (font_size * .6)))
    lines_per_page = profile["lines_per_page"] if numbered else min(40, int((792 - 2 * margin * 72 - 30) / 15))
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
            marker = seg.dialogue_role + ("" if base == "B4" else ".")
            body = prefix + f"    {marker}    " + text
        elif numbered and re.match(r"^[QA]\.\s", text):
            body = prefix + text
        else:
            body = prefix + (f"{label}: " if label else "") + text
        wrapped = textwrap.wrap(body, width=width, subsequent_indent="    " if action else "",
                                break_long_words=True, break_on_hyphens=False) or [""]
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
    title_lines = [title, order.reference, template["label"], "CERTIFIED TRANSCRIPT" if getattr(order,"certification_required",False) else "UNOFFICIAL / REFERENCE COPY"]
    if base == "B3":
        title_lines.extend(["Claim: " + order.reference, private(options.get("parties") or "Parties not recorded")])
    if base == "B5":
        title_lines = [title, private(options.get("recording_date") or "Date not recorded"),
                       private(options.get("parties") or ", ".join(v for v in speakers.values() if v))]
    front = [{"title": "Title", "lines": title_lines}]
    if base in {"B1", "B2", "B3", "B4"} and options.get("include_appearances", True):
        front.append({"title": "Appearances", "lines": sorted({
            private(v) for v in speakers.values() if v
        }) or ["None recorded"]})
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
        {"title": "Sensitive-data index", "lines": sensitive_index_lines(index)},
    ])
    return {"template": template, "pages": pages, "lines_per_page": lines_per_page,
            "font_size_pt": font_size, "line_height_pt": line_height,
            "front": front, "back": back, "sensitive_index": index}


def volumes(layout):
    """Split into separately bound volumes whose page numbers continue. Empty when one document is enough."""
    size, pages = layout["template"]["options"].get("volume_pages", 0), layout["pages"]
    if not size or len(pages) <= size:
        return []
    starts = range(0, len(pages), size)
    result = []
    for number, start in enumerate(starts, 1):
        chunk = pages[start:start + size]
        first, last = start + 1, start + len(chunk)
        index = [e for e in layout["sensitive_index"] if first <= e["page"] <= last]
        front = []
        for part in layout["front"]:
            lines = part["lines"]
            if part["title"] == "Title":
                lines = [*lines, f"VOLUME {number} OF {len(starts)}", f"Pages {first}–{last}"]
            elif part["title"] == "Index":
                lines = [f"Transcript body · pages {first}–{last}"]
            front.append({**part, "lines": lines})
        back = []
        for part in layout["back"]:
            if part["title"] == "Sensitive-data index":
                part = {**part, "lines": sensitive_index_lines(index)}
            elif part["title"] == "Changes and signature" and last != len(pages):
                continue  # the deponent signs once, at the end of the record
            back.append(part)
        result.append({**layout, "pages": chunk, "first_page": first, "last_page": last, "number": number,
                       "front": front, "back": back, "sensitive_index": index})
    return result


def sensitive_index_lines(index):
    return [f"{e['category']} — page {e['page']}, line {e['line']}" for e in index] or ["None found"]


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
    .line{display:flex;gap:1em;white-space:pre-wrap}
    .ln{width:2em;color:#64748b;text-align:right}.ruled{border:1px solid #64748b}
    header{font-size:12px;margin-bottom:1em}</style>"""
    style += f"<style>.line{{font-size:{layout['font_size_pt']}pt;line-height:{layout['line_height_pt']}pt}}</style>"
    return f"<!doctype html><html><head><meta charset='utf-8'>{style}</head><body>{''.join(sections)}</body></html>"
