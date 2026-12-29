"""Draw the template engine's pages as PDF, Word and preview pictures, and read turns back out of an uploaded document."""

import re
from io import BytesIO
from pathlib import Path
from xml.sax.saxutils import escape

from app.core.errors import DomainError
from app.documents.actions import action_text
from app.documents.formal import _BY, _HEADING, LINES, Page, Turn
from app.documents.invoice_design import _ONE_AT_A_TIME

# kind: (font size, line height, left edge, first baseline) in points
_COURT, _SHEET, _PLAIN = (12, 24, 90, 88), (12, 17, 80, 88), (11, 15.5, 72, 80)
_BOX = (82, 70, 560)  # left, top and right edge of the ruled box


def _look(page: Page):
    return _COURT if page.numbered else _PLAIN if page.kind == "plain" else _SHEET


def _fonts():
    import pymupdf

    folders = [(Path("C:/Windows/Fonts"), ("cour.ttf", "courbd.ttf")), *(
        (Path("/usr/share/fonts/truetype") / name, ("LiberationMono-Regular.ttf", "LiberationMono-Bold.ttf"))
        for name in ("liberation2", "liberation")
    )]  # fmt: skip
    for folder, names in folders:
        if all((folder / n).is_file() for n in names):
            return [pymupdf.Font(fontfile=str(folder / n)) for n in names]
    return [pymupdf.Font("cour"), pymupdf.Font("cobo")]


def _draw(pages):
    import pymupdf

    pdf, (plain, bold) = pymupdf.open(), _fonts()
    for page in pages:
        sheet = pdf.new_page(width=612, height=792)
        ink = pymupdf.TextWriter(sheet.rect)
        size, step, left, top = _look(page)
        if page.kind != "title" and not (page.kind == "plain" and page.number == 1):
            ink.append((560 - len(str(page.number)) * 7.2, 50), str(page.number), plain, 12)
        for i, row in enumerate(page.rows):
            for col, text, strong in row:
                ink.append((left + col * size * 0.6, top + i * step), text, bold if strong else plain, size)
        if page.numbered:
            for n in range(1, LINES + 1):
                ink.append((70 - len(str(n)) * 7.2, top + (n - 1) * step), str(n), plain, 12)
        ink.write_text(sheet)
        if page.ruled:
            sheet.draw_rect(pymupdf.Rect(_BOX[0], _BOX[1], _BOX[2], _BOX[1] + LINES * step), width=0.8)
    return pdf


# Courier draws these pairs with one shape. Name the everyday one, so numbers and words can be searched and copied.
_TWINS = {b"00ad": b"002d", b"00a0": b"0020", b"037e": b"003b", b"2219": b"00b7", b"2215": b"002f", b"2010": b"002d", b"2011": b"002d"}


def _searchable(pdf):
    for xref in range(1, pdf.xref_length()):
        kind, value = pdf.xref_get_key(xref, "ToUnicode")
        if kind == "xref":
            stream = int(value.split()[0])
            table = pdf.xref_stream(stream)
# Each line is `<glyph> <character>`, so only its last entry may change.
            fixed = table
            for twin, plain in _TWINS.items():
                fixed = re.sub(rb"(>\s*)<%s>(?=\s*[\r\n])" % twin, rb"\g<1><%s>" % plain, fixed, flags=re.IGNORECASE)
            if fixed != table:
                pdf.update_stream(stream, fixed)


def to_pdf(pages) -> bytes:
    with _ONE_AT_A_TIME:
        pdf = _draw(pages)
        _searchable(pdf)
        data = pdf.tobytes(garbage=3, deflate=True)
        pdf.close()
    return data


def pictures(pages, dpi=80) -> list[bytes]:
    with _ONE_AT_A_TIME:
        pdf = _draw(pages)
        out = [page.get_pixmap(dpi=dpi).tobytes("png") for page in pdf]
        pdf.close()
    return out


def _legal(text: str) -> str:
    return escape(re.sub(r"[\x00-\x08\x0b\x0c\x0e-\x1f\ufffe\uffff]", "", text))


def _paragraph(runs, size, step, *, new_page=False, right=False):
    spacing = f'<w:spacing w:before="0" w:after="0" w:line="{round(step * 20)}" w:lineRule="exact"/>'
    props = f"{'<w:pageBreakBefore/>' if new_page else ''}{spacing}{'<w:jc w:val=\"right\"/>' if right else ''}"
    font = '<w:rFonts w:ascii="Courier New" w:hAnsi="Courier New" w:cs="Courier New"/>'
    body = "".join(
        f'<w:r><w:rPr>{font}{"<w:b/>" if strong else ""}<w:sz w:val="{round(size * 2)}"/></w:rPr>'
        f'<w:t xml:space="preserve">{_legal(text)}</w:t></w:r>'
        for text, strong in runs
    )
    return f"<w:p><w:pPr>{props}</w:pPr>{body}</w:p>"


def _runs(row):
    """The same grid as the PDF, written with spaces."""
    runs, at = [], 0
    for col, text, strong in row:
        if col > at:
            runs.append((" " * (col - at), False))
        runs.append((text, strong))
        at = max(at, col) + len(text)
    return runs


def _court_table(page, size, step):
    line = '<w:{0} w:val="single" w:sz="6" w:space="0" w:color="000000"/>'
    borders = "".join(line.format(edge) for edge in ("top", "left", "bottom", "right")) if page.ruled else ""
    rows = page.rows + [[]] * (LINES - len(page.rows))
    numbers = "".join(_paragraph([(str(n), False)], size, step, right=True) for n in range(1, LINES + 1))
    lines = "".join(_paragraph(_runs(row), size, step) for row in rows)
    margin = '<w:tcMar><w:left w:w="{0}" w:type="dxa"/><w:right w:w="{1}" w:type="dxa"/></w:tcMar>'
    return (
        '<w:tbl><w:tblPr><w:tblW w:w="10260" w:type="dxa"/><w:tblLayout w:type="fixed"/></w:tblPr>'
        '<w:tblGrid><w:gridCol w:w="700"/><w:gridCol w:w="9560"/></w:tblGrid><w:tr><w:trPr><w:cantSplit/></w:trPr>'
        f'<w:tc><w:tcPr><w:tcW w:w="700" w:type="dxa"/>{margin.format(0, 200)}</w:tcPr>{numbers}</w:tc>'
        f'<w:tc><w:tcPr><w:tcW w:w="9560" w:type="dxa"/><w:tcBorders>{borders}</w:tcBorders>{margin.format(140, 0)}</w:tcPr>{lines}</w:tc>'
        "</w:tr></w:tbl>"
    )


def to_docx(pages) -> bytes:
    from docx import Document
    from docx.oxml import parse_xml
    from docx.shared import Pt

    doc = Document()
    section = doc.sections[0]
    section.page_width, section.page_height = Pt(612), Pt(792)
    section.top_margin, section.bottom_margin = Pt(36), Pt(30)
    section.left_margin, section.right_margin = Pt(42), Pt(36)
    doc.styles["Normal"].font.name = "Courier New"
    body = doc.element.body
    parts = []
    for n, page in enumerate(pages):
        size, step, left, _ = _look(page)
        shown = "" if page.kind == "title" or (page.kind == "plain" and page.number == 1) else str(page.number)
        parts.append(_paragraph([(shown, False)] if shown else [], 12, 20, new_page=n > 0, right=True))
        if page.numbered:
            parts.append(_court_table(page, size, step))
        else:
            indent = " " * round((left - 42) / (size * 0.6))
            parts += [_paragraph([(indent, False), *_runs(row)] if row else [], size, step) for row in page.rows]
    word = "http://schemas.openxmlformats.org/wordprocessingml/2006/main"
    end = body.sectPr
    for node in list(parse_xml(f'<w:body xmlns:w="{word}">{"".join(parts)}</w:body>')):
        end.addprevious(node)
    out = BytesIO()
    doc.save(out)
    return out.getvalue()


# ---- Reading an uploaded transcript --------------------------------------------------------------------------------

_TIME = re.compile(r"^[\[(]?(?:(\d{1,2}):)?(\d{1,2}):(\d{2})(?:[.,]\d+)?[\])]?\s*[-–]?\s*")
_QA = re.compile(r"^([QA])(?:[.:]\s*|\t+|\s{2,})(\S.*)$", re.DOTALL)
_NAME = re.compile(
    r"^((?:SPEAKER|Speaker)\s+\w{1,12}|[A-Z][A-Z0-9 .,'’&()/#-]{1,45}|[A-Z][\w.'’-]*(?:\s+(?:[A-Z(][\w.'’)-]*|de|la|van|von|of|the)){0,4})"
    r"(\s*[\[(]?(?:\d{1,2}:)?\d{1,2}:\d{2}[\])]?)?\s*:\s+(\S.*)$",
    re.DOTALL,
)
_NOT_NAMES = {"date", "time", "location", "note", "participants", "style", "title", "subject", "re", "recording length",
              "case", "cause no", "judge", "present", "duration", "page"}  # fmt: skip


def _lines(kind: str, data: bytes) -> list[str]:
    if kind == "docx":
        from docx import Document
        from docx.table import Table

        out = []
        for block in Document(BytesIO(data)).iter_inner_content():
            if isinstance(block, Table):
                for row in block.rows:
                    cells = list(dict.fromkeys(cell._tc for cell in row.cells))
                    texts = [cell.text for cell in row.cells if cell._tc in cells and not cells.remove(cell._tc)]
                    columns = [t.split("\n") for t in texts if not re.fullmatch(r"[\d\s]*", t)]
                    out += columns[0] if len(columns) == 1 else [" ".join(t.strip() for t in texts if t.strip())]
            else:
                out += block.text.split("\n")
        return out
    import pymupdf

    with _ONE_AT_A_TIME, pymupdf.open(stream=data, filetype="pdf") as pdf:
        pages = [page.get_text("text", sort=True).splitlines() for page in pdf]
    out = []
    for page in pages:
        # Printed line and page numbers are part of the old layout, not of the words.
        page = [line for line in page if line.strip()]
        numbered = sum(bool(re.match(r"\s*\d{1,2}(\s|$)", line)) for line in page) >= max(8, len(page) * 0.6)
        for line in page:
            if re.fullmatch(r"\s*(?:Page\s+)?\d{1,4}\s*", line):
                continue
            out.append(re.sub(r"^\s*\d{1,2}(?=\s)", "", line) if numbered else line)
    return out


_OPENS = re.compile(r"^P\s*R\s*O\s*C\s*E\s*E\s*D\s*I\s*N\s*G\s*S$")
_CLOSES = re.compile(r"^(?:REPORTER'?’?S CERTIFICAT(?:E|ION)|CERTIFICAT(?:E|ION)(?: OF .{3,40})?|CHANGES AND SIGNATURE|PER-MATTER GLOSSARY.*)$", re.IGNORECASE)


def read_turns(kind: str, data: bytes) -> tuple[list[Turn], list[str]]:
    """The speakers and words of an uploaded transcript, and the old front and end pages that are not part of them."""
    lines = [re.sub("\u00ad(?=.)", "-", line).strip() for line in _lines(kind, data)]
    left_out: list[str] = []
    if opens := next((i for i, line in enumerate(lines) if _OPENS.match(line)), None):
        left_out += [line for line in lines[:opens] if line]
        lines = lines[opens + 1:]
    elif opens == 0:
        lines = lines[1:]
    closes = next((i for i, line in enumerate(lines) if i > len(lines) // 3 and _CLOSES.match(line)), None)
    after = [line for line in lines[closes:] if line] if closes else []
    lines = lines[:closes] if closes else lines
    if not any(lines):
        raise DomainError("This file has no readable text, so a template can't be applied. It may be a scan.", code="NO_TEXT")
    turns: list[Turn] = []
    opening: list[str] = []
    started, gap = False, False
    for line in lines:
        if not line:
            gap = True
            continue
        ms, text = None, line
        if (m := _TIME.match(text)) and m.end() < len(text):
            ms = ((int(m[1] or 0) * 60 + int(m[2])) * 60 + int(m[3])) * 1000
            text = text[m.end():]
        flat = re.sub(r"\s+", " ", text)
        turn = None
        if _HEADING.match(flat):
            turn = Turn(flat, kind="heading")
        elif _BY.match(flat):
            turn = Turn(flat, kind="by")
        elif re.fullmatch(r"[(\[][^()\[\]]{3,}[)\]]", flat):
            turn = Turn(action_text(re.sub(r"^\[(.*)\]$", r"(\1)", flat)), kind="action")
        elif m := _QA.match(text):
            turn = Turn(re.sub(r"\s+", " ", m[2]), role=m[1], ms=ms)
        elif (m := _NAME.match(flat)) and m[1].strip().lower() not in _NOT_NAMES:
            if m[2] and ms is None:
                t = _TIME.match(m[2].strip())
                ms = ((int(t[1] or 0) * 60 + int(t[2])) * 60 + int(t[3])) * 1000 if t else None
            turn = Turn(m[3], speaker=m[1].strip(), ms=ms)
        if turn:
            if turn.kind == "dialogue" and ms is None and (t := re.match(r"\[(\d{1,2}):(\d{2}):(\d{2})\]\s+", turn.text)):
                turn.ms, turn.text = ((int(t[1]) * 60 + int(t[2])) * 60 + int(t[3])) * 1000, turn.text[t.end():]
            started = started or turn.kind in {"dialogue", "heading", "by"}
            turns.append(turn)
        elif not started:
            opening.append(flat)
        elif turns[-1].kind != "dialogue":
            turns.append(Turn(flat, ms=ms))
        else:
            turns[-1].text += ("\n" if gap and kind == "docx" else " ") + flat
        gap = False
    if not started:  # no speaker names anywhere: keep every paragraph as it is
        return [Turn(re.sub(r"\s+", " ", line)) for line in lines if line], left_out + after
    return turns, left_out + opening + after
