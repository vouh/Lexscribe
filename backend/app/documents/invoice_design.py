"""Invoice designs: a theme plus an ordered list of sections, drawn straight to PDF.

The editor's live picture, the client's copy and the emailed file all come from `render`, so what an admin sees is
what the client gets. Everything typed is escaped, colours must be hex and numbers are clamped.
"""

import re
import threading
from functools import lru_cache
from html import escape

import pymupdf

WIDTH, HEIGHT, MARGIN = 612, 792, 56
LEFT, RIGHT, BOTTOM = MARGIN, WIDTH - MARGIN, HEIGHT - MARGIN
MAX_BLOCKS = 30
TYPES = ("header", "title", "details", "items", "total", "text", "divider", "spacer", "footer")
FIELDS = ("client", "email", "number", "issued", "due", "order", "terms")
FIELD_LABELS = {
    "client": "Billed to", "email": "Email", "number": "Invoice no.", "issued": "Issued", "due": "Valid until",
    "order": "Order", "terms": "Terms",
}  # fmt: skip
THEME = {
    "paper": "#ffffff", "ink": "#1d224c", "muted": "#6b6d86", "accent": "#b8892b", "line": "#e4dfd3",
    "band": "#1d224c", "font": "serif",
}  # fmt: skip
_ONE_AT_A_TIME = threading.Lock()  # the PDF library is not safe to use from two threads
_HEX = re.compile(r"^#[0-9a-fA-F]{6}$")
_SCALE = (
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="{}" stroke-width="1.5" '
    'stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v18"/><path d="m19 8 3 8a5 5 0 0 1-6 0zV7"/>'
    '<path d="M3 7h1a17 17 0 0 0 8-2 17 17 0 0 0 8 2h1"/><path d="m5 8 3 8a5 5 0 0 1-6 0zV7"/><path d="M7 21h10"/></svg>'
)

_FOOTER = "LexScribe Solutions · Confidential legal transcription"
_THANKS = "Thank you for your trust. Please quote {number} in any message about this invoice."


def _blocks(*items) -> list[dict]:
    return [{"id": f"s{i}", "type": kind, **props} for i, (kind, props) in enumerate(items, 1)]


STARTERS = [
    {"ref": "starter:signature", "name": "Signature", "design": {"theme": {"paper": "#fffdf9"}, "blocks": _blocks(
        ("header", {"align": "left", "style": "plain"}), ("divider", {"tone": "accent"}),
        ("title", {"text": "Invoice", "align": "left"}), ("details", {"columns": 2, "fields": list(FIELDS)}),
        ("items", {}), ("total", {}), ("text", {"text": _THANKS, "align": "left"}), ("footer", {"text": _FOOTER, "align": "center"}))}},
    {"ref": "starter:midnight", "name": "Midnight", "design": {"theme": {"accent": "#d9a441"}, "blocks": _blocks(
        ("header", {"align": "left", "style": "band"}), ("title", {"text": "Invoice", "align": "right"}),
        ("details", {"columns": 3, "fields": ["client", "number", "issued", "email", "order", "due"]}),
        ("items", {}), ("total", {}), ("text", {"text": _THANKS, "align": "left"}), ("footer", {"text": _FOOTER, "align": "left"}))}},
    {"ref": "starter:minimal", "name": "Minimal", "design": {"theme": {"font": "sans", "ink": "#16181d", "muted": "#7a7d85", "accent": "#16181d", "line": "#e7e7e9", "band": "#16181d"}, "blocks": _blocks(
        ("header", {"align": "left", "style": "plain"}), ("spacer", {"height": 30}), ("title", {"text": "Invoice", "align": "left"}),
        ("details", {"columns": 3, "fields": ["client", "number", "issued", "order", "due", "terms"]}),
        ("items", {}), ("total", {}), ("footer", {"text": _FOOTER, "align": "left"}))}},
    {"ref": "starter:chancery", "name": "Chancery", "design": {"theme": {"paper": "#fbf8f1", "ink": "#2a2420", "muted": "#7d7266", "accent": "#8a6a2f", "line": "#ddd2bd", "band": "#2a2420"}, "blocks": _blocks(
        ("header", {"align": "center", "style": "plain"}), ("divider", {"tone": "accent"}), ("title", {"text": "Invoice", "align": "center"}),
        ("details", {"columns": 2, "fields": ["client", "number", "order", "issued", "terms", "due"]}),
        ("items", {}), ("total", {}), ("divider", {"tone": "line"}), ("text", {"text": "With our compliments, and thank you for your trust.", "align": "center"}),
        ("footer", {"text": _FOOTER, "align": "center"}))}},
    {"ref": "starter:emerald", "name": "Emerald", "design": {"theme": {"ink": "#12352d", "muted": "#647a73", "accent": "#a98232", "line": "#dbe3df", "band": "#12352d"}, "blocks": _blocks(
        ("header", {"align": "center", "style": "band"}), ("title", {"text": "Invoice", "align": "left"}),
        ("details", {"columns": 2, "fields": ["client", "number", "email", "issued", "order", "due"]}),
        ("items", {}), ("total", {}), ("text", {"text": _THANKS, "align": "left"}), ("footer", {"text": _FOOTER, "align": "center"}))}},
]  # fmt: skip
SAMPLE = {
    "client": "Whitfield & Owens LLP", "email": "accounts@example.com", "number": "L7K4Q2", "issued": "12 March 2026",
    "due": "26 March 2026", "order": "Alubone v. Rivergate", "terms": "50% before work, 50% when ready", "currency": "USD",
    "lines": [{"label": "Deposition transcript, certified format", "amount": "640.00"}, {"label": "Expedited turnaround", "amount": "160.00"}],
    "total": "800.00", "note": "50% before work starts, 50% when the transcript is ready.", "paid": False,
}  # fmt: skip


def _int(value, low, high, default):
    try:
        return max(low, min(high, int(value)))
    except (TypeError, ValueError):
        return default


def clean(design) -> dict:
    """A safe copy of a design. Unknown sections and settings are dropped, never drawn."""
    design = design if isinstance(design, dict) else {}
    given = design.get("theme") if isinstance(design.get("theme"), dict) else {}
    theme = {k: given[k] if isinstance(given.get(k), str) and _HEX.match(given[k]) else v for k, v in THEME.items() if k != "font"}
    theme["font"] = "sans" if given.get("font") == "sans" else "serif"
    blocks = []
    listed = design.get("blocks") if isinstance(design.get("blocks"), list) else []
    for i, raw in enumerate(listed[:MAX_BLOCKS]):
        if not isinstance(raw, dict) or raw.get("type") not in TYPES:
            continue
        kind = raw["type"]
        block = {"id": str(raw.get("id") or f"s{i + 1}")[:40], "type": kind}
        if raw.get("hidden") is True:
            block["hidden"] = True
        if kind in {"header", "title", "text", "footer"}:
            block["align"] = raw.get("align") if raw.get("align") in {"left", "center", "right"} else "left"
        if kind in {"title", "text", "footer"}:
            text = re.sub(r"\n{3,}", "\n\n", str(raw.get("text") or "").replace("\r", ""))
            block["text"] = text[: 60 if kind == "title" else 1000]
        if kind == "header":
            block["style"] = "band" if raw.get("style") == "band" else "plain"
        elif kind == "details":
            fields = raw.get("fields") if isinstance(raw.get("fields"), list) else FIELDS
            block["fields"] = [f for f in dict.fromkeys(f for f in fields if isinstance(f, str)) if f in FIELDS]
            block["columns"] = _int(raw.get("columns"), 1, 3, 2)
        elif kind == "divider":
            block["tone"] = "accent" if raw.get("tone") == "accent" else "line"
        elif kind == "spacer":
            block["height"] = _int(raw.get("height"), 4, 160, 24)
        blocks.append(block)
    # An invoice always says what is owed, whatever sections were removed.
    if not any(b["type"] == "total" and not b.get("hidden") for b in blocks):
        blocks = [b for b in blocks if b["type"] != "total"] + [{"id": "total", "type": "total"}]
    return {"theme": theme, "blocks": blocks}


def amount(value, currency="USD") -> str:
    return f"${float(value):,.2f}" if currency == "USD" else f"{currency} {float(value):,.2f}"


def _rgb(value):
    return tuple(int(value[i : i + 2], 16) / 255 for i in (1, 3, 5))


@lru_cache(maxsize=32)
def _mark(colour) -> bytes:
    with pymupdf.open("svg", _SCALE.format(colour).encode()) as svg:
        return svg.convert_to_pdf()


class _Sheet:
    def __init__(self, theme):
        self.theme, self.doc = theme, pymupdf.open()
        self.font = "serif" if theme["font"] == "serif" else "sans-serif"
        self.new_page()

    def new_page(self):
        self.page = self.doc.new_page(width=WIDTH, height=HEIGHT)
        self.page.draw_rect(self.page.rect, color=None, fill=_rgb(self.theme["paper"]))
        self.y = MARGIN

    def room(self, height):
        if self.y + height > BOTTOM and self.y > MARGIN:
            self.new_page()

    def _css(self, size, colour, align, bold, font):
        return (f"* {{font-family:{font or self.font};font-size:{size}pt;line-height:1.35;color:{colour};text-align:{align};"
                f"font-weight:{'bold' if bold else 'normal'}}} p,body {{margin:0;padding:0}}")  # fmt: skip

    def measure(self, text, x0, x1, size, *, bold=False, font=None):
        html = f"<p>{escape(text).replace(chr(10), '<br/>')}</p>"
        story = pymupdf.Story(html, user_css=self._css(size, "#000000", "left", bold, font))
        _, filled = story.place(pymupdf.Rect(0, 0, x1 - x0, 5000))
        return min(filled[3] + 1, BOTTOM - MARGIN), html

    def write(self, text, x0, x1, size, *, y=None, colour=None, align="left", bold=False, font=None) -> float:
        """Draw wrapped text in any script and return its height."""
        if not text.strip():
            return 0
        height, html = self.measure(text, x0, x1, size, bold=bold, font=font)
        top = self.y if y is None else y
        css = self._css(size, colour or self.theme["ink"], align, bold, font)
        self.page.insert_htmlbox(pymupdf.Rect(x0, top, x1, top + height + 1), html, css=css, scale_low=0)
        return height

    def tracked(self, text, x, y, size, colour, *, gap=1.5, align="left", bold=False):
        """Spaced capitals for labels and the wordmark."""
        font = pymupdf.Font("hebo" if bold else "helv")
        wide = sum(font.text_length(c, size) + gap for c in text) - gap
        x = x - wide if align == "right" else x - wide / 2 if align == "center" else x
        writer = pymupdf.TextWriter(self.page.rect, color=_rgb(colour))
        for c in text:
            writer.append((x, y), c, font=font, fontsize=size)
            x += font.text_length(c, size) + gap
        writer.write_text(self.page)

    def rule(self, colour, width=0.7, x0=LEFT, x1=RIGHT):
        self.page.draw_line((x0, self.y), (x1, self.y), color=_rgb(colour), width=width)


def _logo(s: _Sheet, align, y, ink, soft):
    size, name = 34, pymupdf.Font("tibo" if s.theme["font"] == "serif" else "hebo")
    wide = size + 10 + max(name.text_length("LexScribe", 21), 100)
    x = RIGHT - wide if align == "right" else (WIDTH - wide) / 2 if align == "center" else LEFT
    with pymupdf.open("pdf", _mark(s.theme["accent"])) as mark:
        s.page.show_pdf_page(pymupdf.Rect(x, y, x + size, y + size), mark, 0)
    writer = pymupdf.TextWriter(s.page.rect, color=_rgb(ink))
    writer.append((x + size + 10, y + 18), "LexScribe", font=name, fontsize=21)
    writer.write_text(s.page)
    s.tracked("SOLUTIONS", x + size + 11, y + 31, 7.5, soft, gap=3.2)


def _header(s, block, data):
    if block["style"] == "band":
        top = 0 if s.y <= MARGIN else s.y
        s.page.draw_rect(pymupdf.Rect(0, top, WIDTH, top + 98), color=None, fill=_rgb(s.theme["band"]))
        s.page.draw_rect(pymupdf.Rect(0, top + 98, WIDTH, top + 100), color=None, fill=_rgb(s.theme["accent"]))
        _logo(s, block["align"], top + 32, "#ffffff", "#d8d9e4")
        s.y = top + 128
    else:
        s.room(60)
        _logo(s, block["align"], s.y, s.theme["ink"], s.theme["muted"])
        s.y += 56


def _title(s, block, data):
    text = "Receipt" if data["paid"] and block["text"].strip().lower() == "invoice" else block["text"]
    if data.get("document_type") == "quotation" and block["text"].strip().lower() in {"invoice", "receipt", "quotation"}:
        text = "Quotation"
    s.room(60)
    s.y += s.write(text, LEFT, RIGHT, 30, align=block["align"]) + 16


def _details(s, block, data):
    fields = [f for f in block["fields"] if data.get(f)]
    columns, gap = block["columns"], 24
    wide = (RIGHT - LEFT - gap * (columns - 1)) / columns
    for start in range(0, len(fields), columns):
        row = fields[start : start + columns]
        height = max(s.measure(str(data[f]), 0, wide, 10.5)[0] for f in row)
        s.room(height + 28)
        for i, field in enumerate(row):
            x = LEFT + i * (wide + gap)
            label = "Receipt no." if field == "number" and data["paid"] else FIELD_LABELS[field]
            if data.get("document_type") == "quotation" and field == "number":
                label = "Quotation no."
            s.tracked(label.upper(), x, s.y + 7, 6.5, s.theme["muted"], gap=1.1)
            s.write(str(data[field]), x, x + wide, 10.5, y=s.y + 12)
        s.y += height + 26
    s.y += 8


def _items(s, block, data):
    s.room(70)
    s.tracked("DESCRIPTION", LEFT, s.y + 7, 6.5, s.theme["muted"], gap=1.1)
    s.tracked("AMOUNT", RIGHT, s.y + 7, 6.5, s.theme["muted"], gap=1.1, align="right")
    s.y += 16
    s.rule(s.theme["ink"], 0.9)
    s.y += 11
    for line in data["lines"]:
        height, _ = s.measure(line["label"], LEFT, RIGHT - 130, 10.5)
        s.room(height + 24)
        s.write(line["label"], LEFT, RIGHT - 130, 10.5)
        s.write(amount(line["amount"], data["currency"]), RIGHT - 120, RIGHT, 10.5, align="right")
        s.y += height + 11
        s.rule(s.theme["line"])
        s.y += 11


def _total(s, block, data):
    s.room(80)
    s.tracked("TOTAL PAID" if data["paid"] else "TOTAL", RIGHT - 230, s.y + 17, 8, s.theme["muted"], gap=1.4)
    s.y += s.write(amount(data["total"], data["currency"]), RIGHT - 165, RIGHT, 20, bold=True, align="right") + 3
    s.rule(s.theme["accent"], 1.4, x0=RIGHT - 230)
    s.y += 8
    if data.get("note"):
        s.y += s.write(data["note"], RIGHT - 260, RIGHT, 9, colour=s.theme["muted"], align="right")
    s.y += 26


def _fill(text, data):
    return re.sub(r"\{(client|number|order|total|due|issued)\}",
                  lambda m: amount(data["total"], data["currency"]) if m[1] == "total" else str(data.get(m[1]) or ""), text)  # fmt: skip


def _text(s, block, data):
    text = _fill(block["text"], data)
    if data.get("document_type") == "quotation" and block["text"] == _THANKS:
        text = text.replace("this invoice", "this quotation")
    s.room(s.measure(text, LEFT, RIGHT, 10)[0])
    s.y += s.write(text, LEFT, RIGHT, 10, align=block["align"]) + 14


def _divider(s, block, data):
    s.room(20)
    s.y += 2
    s.rule(s.theme["accent" if block["tone"] == "accent" else "line"], 1 if block["tone"] == "accent" else 0.7)
    s.y += 22


def _spacer(s, block, data):
    s.y = min(s.y + block["height"], BOTTOM)


def _footer(s, block, data):
    """Kept at the foot of the last page when it is the last section."""
    text = _fill(block["text"], data)
    height, _ = s.measure(text, LEFT, RIGHT, 8.5)
    s.room(height + 12)
    if s.last:
        s.y = BOTTOM - height
        s.page.draw_line((LEFT, s.y - 10), (RIGHT, s.y - 10), color=_rgb(s.theme["line"]), width=0.7)
    s.y += s.write(text, LEFT, RIGHT, 8.5, colour=s.theme["muted"], align=block["align"]) + 10


_DRAW = {"header": _header, "title": _title, "details": _details, "items": _items, "total": _total, "text": _text,
         "divider": _divider, "spacer": _spacer, "footer": _footer}  # fmt: skip


def _draw(design, data):
    design = clean(design)
    sheet = _Sheet(design["theme"])
    shown = [b for b in design["blocks"] if not b.get("hidden")]
    for i, block in enumerate(shown):
        sheet.last = i == len(shown) - 1
        _DRAW[block["type"]](sheet, block, data)
    return sheet.doc


def render(design, data) -> bytes:
    with _ONE_AT_A_TIME, _draw(design, data) as doc:
        kind = "Receipt" if data["paid"] else "Quotation" if data.get("document_type") == "quotation" else "Invoice"
        doc.set_metadata({"title": f"{kind} {data['number']}", "author": "LexScribe Solutions"})
        doc.subset_fonts()
        return doc.tobytes(garbage=4, deflate=True)


def pictures(design, data, dpi=100) -> list[bytes]:
    """The same pages as PNG, for the editor."""
    with _ONE_AT_A_TIME, _draw(design, data) as doc:
        return [page.get_pixmap(dpi=dpi).tobytes("png") for page in doc]
