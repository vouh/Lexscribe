"""Render unsigned reference documents from the same pages as the preview."""

from io import BytesIO


def export_docx(layout, reference):
    from docx import Document
    from docx.enum.text import WD_LINE_SPACING
    from docx.oxml import OxmlElement
    from docx.oxml.ns import qn
    from docx.shared import Inches, Pt

    doc = Document()
    section = doc.sections[0]
    section.page_width, section.page_height = Inches(8.5), Inches(11)
    options = layout["template"]["options"]
    margin = options.get("margin_inches", .8)
    section.left_margin = section.right_margin = Inches(margin)
    section.top_margin = section.bottom_margin = Inches(margin)
    style = doc.styles["Normal"]
    style.font.name = {"courier_new": "Courier New", "times_new_roman": "Times New Roman",
                       "arial": "Arial"}[options.get("font", "courier_new")]
    style.font.size = Pt(layout["font_size_pt"])
    style.paragraph_format.space_after = Pt(0)
    style.paragraph_format.space_before = Pt(0)
    style.paragraph_format.line_spacing_rule = WD_LINE_SPACING.EXACTLY
    style.paragraph_format.line_spacing = Pt(layout["line_height_pt"])
    first = True

    def page_break():
        nonlocal first
        if not first:
            doc.add_page_break()
        first = False

    def matter(section):
        lines = section["lines"]
        for i in range(0, max(1, len(lines)), 30):
            page_break()
            doc.add_paragraph(section["title"])
            for line in lines[i:i + 30]:
                doc.add_paragraph(str(line))

    for part in layout["front"]:
        matter(part)
    for n, lines in enumerate(layout["pages"], layout.get("first_page", 1)):
        page_break()
        doc.add_paragraph(f"{reference}  |  p. {n}")
        if layout["template"]["numbered"]:
            lines = list(lines) + [""] * (layout["lines_per_page"] - len(lines))
        for i, line in enumerate(lines, 1):
            p = doc.add_paragraph(f"{i:>2}  {line}" if layout["template"]["numbered"] else line)
            if layout["template"]["ruled"]:
                borders = OxmlElement("w:pBdr")
                for edge in ("left", "right", *(("top",) if i == 1 else ()),
                             *(("bottom",) if i == len(lines) else ())):
                    node = OxmlElement(f"w:{edge}")
                    for key, value in (("val", "single"), ("sz", "4"), ("space", "3"), ("color", "666666")):
                        node.set(qn(f"w:{key}"), value)
                    borders.append(node)
                p._p.get_or_add_pPr().append(borders)
    for part in layout["back"]:
        matter(part)
    out = BytesIO()
    doc.save(out)
    return out.getvalue()


def export_pdf(layout, reference):
    import textwrap
    from pathlib import Path

    import pymupdf as fitz

    pdf = fitz.open()
    numbered = layout["template"]["numbered"]
    options = layout["template"]["options"]
    font_files = {"courier_new": ("cour.ttf", "LiberationMono-Regular.ttf"),
                  "times_new_roman": ("times.ttf", "LiberationSerif-Regular.ttf"),
                  "arial": ("arial.ttf", "LiberationSans-Regular.ttf")}
    windows, linux = font_files[options.get("font", "courier_new")]
    paths = [Path("C:/Windows/Fonts") / windows, Path("/usr/share/fonts/truetype/liberation2") / linux,
             Path("/usr/share/fonts/truetype/liberation") / linux]
    path = next((p for p in paths if p.is_file()), None)
    font = fitz.Font(fontfile=str(path)) if path else fitz.Font("cour")
    margin = options.get("margin_inches", .8) * 72

    def new_page():
        page = pdf.new_page(width=612, height=792)
        page.insert_font(fontname="reference", fontbuffer=font.buffer)
        return page

    def matter(section):
        lines = [part for line in section["lines"] for part in (textwrap.wrap(str(line), 78) or [""])]
        for i in range(0, max(1, len(lines)), 35):
            page = new_page()
            page.insert_text((margin, margin), section["title"], fontname="reference", fontsize=12)
            for j, line in enumerate(lines[i:i + 35]):
                page.insert_text((margin, margin + 26 + 17 * j), line, fontname="reference", fontsize=10)

    for part in layout["front"]:
        matter(part)
    for n, lines in enumerate(layout["pages"], layout.get("first_page", 1)):
        page = new_page()
        page.insert_text((margin, margin), f"{reference}  |  p. {n}", fontname="reference", fontsize=10)
        step = layout["line_height_pt"]
        body_top = margin + 25
        if numbered:
            lines = list(lines) + [""] * (layout["lines_per_page"] - len(lines))
        for i, line in enumerate(lines):
            if numbered:
                page.insert_text((margin, body_top + i * step), str(i + 1), fontname="reference", fontsize=10)
            available = 612 - 2 * margin - (26 if numbered else 0)
            size = layout["font_size_pt"]
            if not numbered:
                size = min(size, size * available / max(font.text_length(line, fontsize=size), 1))
            page.insert_text((margin + (26 if numbered else 0), body_top + i * step), line,
                             fontname="reference", fontsize=size)
        if layout["template"]["ruled"]:
            page.draw_rect(fitz.Rect(margin + 20, body_top - 14, 612 - margin + 4,
                                     body_top + 5 + max(0, len(lines) - 1) * step), color=(.4, .4, .4))
    for part in layout["back"]:
        matter(part)
    data = pdf.tobytes()
    pdf.close()
    return data
