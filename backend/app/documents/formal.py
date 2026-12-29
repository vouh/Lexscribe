"""The transcript template engine: lays a finished transcript out as any version (V1 to V10) of the template catalog
in docs/formal/Formal_Transcript_Templates_and_Examples.pdf.

`build` returns pages of rows on a fixed character grid. `to_pdf` and `to_docx` draw those same pages, so both files
always break at the same line. Nothing is invented: a fact nobody supplied prints as a blank to fill in.
"""

import re
import textwrap
from dataclasses import dataclass, field, replace
from datetime import date

from app.core.errors import DomainError
from app.documents.actions import action_text
from app.documents.layout import _OPEN, _SPAN, display_text, mask_value

BASES = {
    "B1": ("UFM court proceeding", "Hearings, trials and motions"),
    "B2": ("Deposition", "Sworn testimony before trial"),
    "B3": ("EUO / sworn statement", "Examinations under oath"),
    "B4": ("Federal", "Federal court matters"),
    "B5": ("Plain verbatim", "Interviews, meetings and business recordings"),
}
# version: (base, certificate, name)
VERSIONS = {
    "V1": ("B1", "csr", "Stenographic, certified"),
    "V2": ("B1", "transcriber", "From a recording, certified"),
    "V3": ("B1", "none", "Uncertified"),
    "V4": ("B2", "csr", "Stenographic, certified"),
    "V5": ("B2", "transcriber", "From a recording, certified"),
    "V6": ("B2", "none", "Uncertified"),
    "V7": ("B3", "choice", "Sworn statement"),
    "V8": ("B4", "federal", "Federal transcript"),
    "V9": ("B5", "none", "True verbatim"),
    "V10": ("B5", "none", "Clean verbatim"),
}
COURT_WIDTH, PLAIN_WIDTH = 63, 70  # characters on a line
LINES = 25  # numbered lines on a court page
SHEET_ROWS, PLAIN_ROWS = 38, 42  # rows on a front or end page, and on a plain verbatim page
BLANK = "____________"
_HEADING = re.compile(r"^(?:FURTHER |CONTINUED )?(?:RE-?)?(?:DIRECT |CROSS[- ]|VOIR DIRE )?EXAMINATION(?: \(?CONTINU\w+\)?)?[.:]?$", re.IGNORECASE)
_BY = re.compile(r"^BY ((?:MR|MS|MRS|MISS|DR|THE)\b[^:]{1,60}):?$", re.IGNORECASE)
_EXHIBIT = re.compile(r"\b[Ee](?:xhibit|XHIBIT)s?\s+(?:[Nn]o\.?\s*|[Nn]umber\s+)?([A-Z]{1,2}-?\d{1,4}|\d{1,4}|[A-Z])\b(?!['’])")
_ASKS = re.compile(r"\?|^(?:(?:and|now|so|okay|all right|sir|ma'am|officer),?\s+)*(?:please|state|tell|describe|explain|can|could|would|do|did|is|are|was|were|have|has|who|what|when|where|why|how)\b", re.IGNORECASE)
_GENERIC = re.compile(r"^(?:THE )?(?:WITNESS|DEPONENT|CLAIMANT|AFFIANT)$|^SPEAKER\b", re.IGNORECASE)


@dataclass
class Turn:
    """One paragraph of the transcript. `text` may hold {{SENS}} tags."""

    text: str
    speaker: str | None = None
    role: str | None = None  # Q or A
    kind: str = "dialogue"  # dialogue, action, heading (DIRECT EXAMINATION) or by (BY MR. HALE:)
    ms: int | None = None
    marks: list = field(default_factory=list)  # (position in the shown text, category, value)


@dataclass
class Page:
    kind: str
    rows: list  # each row is a list of (column, text, bold)
    number: int = 0
    numbered: bool = False
    ruled: bool = False


FIELD_LABELS = {
    "cause_no": "Cause number", "court": "Court", "district": "District", "county": "County and state",
    "plaintiff": "First party", "plaintiff_role": "First party's role", "defendant": "Second party",
    "defendant_role": "Second party's role", "title": "Proceeding title", "date": "Date", "location": "Location",
    "judge": "Judge", "method": "How it was recorded", "witness": "Witness", "instance_of": "Taken at the request of",
    "start_time": "Start time", "end_time": "End time", "stipulations": "Stipulations", "claim_no": "Claim number",
    "claim_subject": "Claim", "policy_no": "Policy number", "taken_by": "Taken by", "division": "Division",
    "action_type": "Type of action", "appearances": "Appearances", "exhibits": "Exhibits",
    "extra_index": "Extra index lines", "certificate": "Certificate", "sworn": "The witness was sworn",
    "witness_speaker": "Who answers the questions", "signer_name": "Signed by", "signer_title": "Title",
    "signer_number": "CSR number", "signer_expires": "CSR expiry", "signer_firm": "Firm registration number",
    "signer_city": "City and state", "recording_length": "Recording length", "participants": "Participants",
}  # fmt: skip
KINDS = {
    "date": "date", "stipulations": "text", "appearances": "appearances", "exhibits": "text", "extra_index": "text",
    "certificate": "certificate", "sworn": "check", "witness_speaker": "speaker",
}  # fmt: skip
HINTS = {
    "court": "IN THE DISTRICT COURT", "district": "167TH JUDICIAL DISTRICT", "county": "Travis County, Texas",
    "plaintiff_role": "Plaintiff", "defendant_role": "Defendant", "judge": "Carla J. Reyes",
    "exhibits": "1 = Supply agreement", "extra_index": "Ruling of the Court = 9", "division": "Houston Division",
    "action_type": "Criminal Action", "claim_subject": "Claim for benefits", "instance_of": "the Defendant",
}  # fmt: skip
STIPULATION = (
    "It is stipulated by and between counsel that the deposition of {witness} may be taken pursuant to notice and the "
    "Texas Rules of Civil Procedure; that objections, except as to form, are reserved until the time of trial."
)
_CAPTION = ["cause_no", "plaintiff", "plaintiff_role", "defendant", "defendant_role", "court", "district", "county"]
_PEOPLE = ["witness", "witness_speaker", "sworn", "appearances"]
_FIELDS = {
    "B1": [*_CAPTION, "title", "date", "location", "judge", "method", *_PEOPLE, "exhibits", "extra_index"],
    "B2": [*_CAPTION, "date", "start_time", "end_time", "location", "instance_of", "method", *_PEOPLE,
           "stipulations", "exhibits", "extra_index"],
    "B3": ["claim_no", "claim_subject", "policy_no", "title", "date", "location", "taken_by", "method", *_PEOPLE, "certificate"],
    "B4": ["cause_no", "action_type", "plaintiff", "plaintiff_role", "defendant", "defendant_role", "district", "division",
           "title", "date", "judge", *_PEOPLE, "exhibits", "extra_index"],
    "B5": ["title", "date", "recording_length", "participants"],
}  # fmt: skip
_SIGNER = {
    "csr": ["signer_name", "signer_title", "signer_number", "signer_expires", "signer_firm"],
    "transcriber": ["signer_name", "signer_city"], "choice": ["signer_name", "signer_city"],
    "federal": ["signer_name", "signer_title"], "none": [],
}  # fmt: skip
# Worth filling in, but the page reads correctly without them.
_OPTIONAL = {"plaintiff_role", "defendant_role", "start_time", "end_time", "exhibits", "extra_index", "sworn", "certificate",
             "witness_speaker", "signer_firm", "signer_title", "recording_length", "participants", "stipulations", "division"}  # fmt: skip


def fields_for(version: str) -> list[dict]:
    base, certificate, _ = VERSIONS[version]
    names = _FIELDS[base] + _SIGNER[certificate]
    if version == "V1":  # shorthand is part of this version's title page
        names = [n for n in names if n != "method"]
    if version == "V4":
        names = [n for n in names if n != "method"]
    return [
        {"key": n, "label": FIELD_LABELS[n], "type": KINDS.get(n, "line"), "hint": HINTS.get(n, ""),
         "required": n not in _OPTIONAL and not (base == "B1" and n == "witness")}
        for n in names
    ]  # fmt: skip


def clean_details(values: dict | None) -> dict:
    """Known fields only, each within its size."""
    out = {}
    for key, value in (values or {}).items():
        if key == "appearances" and isinstance(value, list):
            out[key] = [
                {"side": str(p.get("side") or "").strip()[:120], "text": str(p.get("text") or "").strip()[:600]}
                for p in value[:16] if isinstance(p, dict) and (str(p.get("side") or "").strip() or str(p.get("text") or "").strip())
            ]  # fmt: skip
        elif key == "sworn":
            out[key] = bool(value)
        elif key in FIELD_LABELS and isinstance(value, (str, int, float)):
            out[key] = str(value).strip()[: 4000 if KINDS.get(key) == "text" else 300]
    if out.get("certificate") not in {"transcriber", "none"}:
        out.pop("certificate", None)
    return out


# ---- Words ---------------------------------------------------------------------------------------------------------

_NUMBER_WORDS = "zero|oh|one|two|three|four|five|six|seven|eight|nine|ten|double|triple"
_FILLER = re.compile(r"(?:(?<=^)|(?<=[\s\"“(]))(?:u+m+|u+h+|e+r+m*|a+h+)\b(?![-'’\w])[,.]?\s*", re.IGNORECASE)
_ASIDE = re.compile(r",\s+(?:you know|I mean),\s+", re.IGNORECASE)
_REPEAT = re.compile(rf"\b(?!(?:{_NUMBER_WORDS})\b)([A-Za-z'’]+(?:\s+[A-Za-z'’]+){{0,3}})(?:,\s+\1\b)+", re.IGNORECASE)


def tidy(text: str) -> str:
    """Clean verbatim: drop um and uh, words set off as fillers, and words said twice. Numbers are left alone."""
    before = None
    while before != text:
        before = text
        text = _FILLER.sub("", text)
        text = _ASIDE.sub(" ", text)
        text = re.sub(r",\s+you know\s*(?:[.?!]|$)", ".", text, flags=re.IGNORECASE)
        text = _REPEAT.sub(r"\1", text)
    text = re.sub(r"\s+([,.?!;:])", r"\1", re.sub(r"[ \t]{2,}", " ", text)).strip(" ,")
    text = re.sub(r"(^|[.?!]\s+)([a-z])", lambda m: m[1] + m[2].upper(), text)
    return "" if not re.search(r"\w", text) else text


class _Words:
    """Turns stored text into the text this copy shows: initials, masking and clean verbatim."""

    def __init__(self, turns, identities, redacted, clean):
        self.identities, self.redacted, self.clean = identities or {}, redacted, clean
        self.private = {}
        if redacted:
            for turn in turns:
                for m in _SPAN.finditer(turn.text):
                    self.private[m[2]] = mask_value(m[2])
                for m in re.finditer(r"\{\{SENS:([A-Z_]+)\}\}(\S+)", _SPAN.sub("", turn.text)):
                    self.private[m[2]] = mask_value(m[2])
            self.private.pop("", None)

    def _show(self, raw):
        text = display_text(raw, redacted=self.redacted, identities=self.identities)
        return tidy(text) if self.clean else text

    def fact(self, text):
        """A detail, speaker or glossary entry, which may repeat something private."""
        text = str(text or "")
        for value, masked in sorted(self.private.items(), key=lambda p: -len(p[0])):
            text = text.replace(value, masked)
        return display_text(text, identities=self.identities)

    def shown(self, turn: Turn) -> Turn:
        marks = []
        for m in _OPEN.finditer(turn.text):
            before = turn.text[: m.start()]
            at = len(self._show(before)) + (1 if before[-1:].isspace() and before.strip() else 0)
            span = _SPAN.match(turn.text, m.start())
            value = span[2] if span else re.match(r"\S*", turn.text[m.end():])[0]
            marks.append((at, m[1], self.fact(value)))
        speaker = self.fact(turn.speaker).strip() if turn.speaker else None
        return replace(turn, text=self._show(turn.text), speaker=speaker or None, marks=marks)


def _merge(turns, *, stamps, interval, clean):
    """One paragraph per change of speaker, however many pieces it was typed in. Timestamps are added here."""
    out, last_speaker, last_stamp = [], object(), None
    for turn in turns:
        if not turn.text:
            continue
        talk = turn.kind == "dialogue"
        who = (turn.speaker, turn.role)
        joined = talk and out and out[-1].kind == "dialogue" and who == last_speaker and (turn.speaker or turn.role)
        stamp = ""
        if talk and turn.ms is not None and (
            stamps == "speaker_change" and not joined
            or stamps == "periodic" and (last_stamp is None or turn.ms - last_stamp >= interval * 1000)
        ):
            stamp, last_stamp = clock(turn.ms), turn.ms
        text = f"[{stamp}] {turn.text}" if stamp else turn.text
        shift = len(text) - len(turn.text)
        if joined:
            previous = out[-1]
            shift += len(previous.text) + 1
            previous.text += " " + text
        else:
            previous = replace(turn, text=text, marks=[])
            out.append(previous)
        previous.marks += [(at + shift, *rest) for at, *rest in turn.marks]
        last_speaker = who if talk else object()
    return out


def clock(ms: int) -> str:
    hours, rest = divmod(max(0, ms) // 1000, 3600)
    return f"{hours:02}:{rest // 60:02}:{rest % 60:02}"


def _roles(turns, witness_speaker):
    """Work out questions and answers when the transcript only names the speakers."""
    turns = [
        replace(t, text=t.text[m.end():], role=m[1], marks=[(max(0, at - m.end()), *rest) for at, *rest in t.marks])
        if t.kind == "dialogue" and not t.role and (m := re.match(r"([QA])[.:]\s+", t.text)) else t
        for t in turns
    ]  # fmt: skip
    if any(t.role == "A" for t in turns):
        return turns
    names = {t.speaker for t in turns if t.speaker}
    witness = next((n for n in names if witness_speaker and n.casefold() == witness_speaker.casefold()), None) or next(
        (n for n in sorted(names) if _GENERIC.match(n) and not n.upper().startswith("SPEAKER")), None
    )
    if not witness:
        return turns
    out, examiner = list(turns), None
    for i, turn in enumerate(out):
        if turn.kind != "dialogue" or turn.speaker != witness:
            continue
        out[i] = replace(turn, role="A")
        # The words just before an answer are the question, unless they are an objection or a remark.
        j = i - 1
        while j >= 0 and out[j].kind == "dialogue" and out[j].speaker == out[i - 1].speaker and not out[j].role:
            j -= 1
        block = out[j + 1:i]
        if not block or not block[0].speaker or re.match(r"objection\b", block[0].text, re.IGNORECASE):
            continue
        if (block[0].speaker.upper() != "THE COURT" and _ASKS.search(block[0].text)) or any("?" in t.text for t in block) or block[0].speaker == examiner:
            examiner = block[0].speaker
            out[j + 1:i] = [replace(t, role="Q") for t in block]
    return out


# ---- Grid ----------------------------------------------------------------------------------------------------------


def _center(text, width, bold=False):
    return [(max(0, (width - len(text)) // 2), text, bold)]


def _centered(text, width, bold=False):
    return [_center(line, width, bold) for line in textwrap.wrap(text, width - 6)] or [[]]


def _spaced(word):
    return " ".join(word.upper())


def _wrap(text, first_col, wrap_col, width):
    """[(column, line, where the line starts in `text`)], breaking only between words unless a word is too long."""
    rows, col, line, start = [], first_col, "", 0
    for n, paragraph in enumerate(re.finditer(r"[^\n]+", text)):
        if n:
            rows.append((col, line, start))
            col, line = first_col, ""
        for word in re.finditer(r"\S+", paragraph[0]):
            piece, at = word[0], paragraph.start() + word.start()
            if line and col + len(line) + 1 + len(piece) > width:
                rows.append((col, line, start))
                col, line = wrap_col, ""
            while col + len(piece) > width and not line:
                room = max(1, width - col)
                rows.append((col, piece[:room], at))
                piece, at, col = piece[room:], at + room, wrap_col
            if not line:
                start = at
            line = f"{line} {piece}" if line else piece
    if line:
        rows.append((col, line, start))
    return rows


class _Body:
    """Numbered court pages, filled a line at a time."""

    def __init__(self, width):
        self.width, self.rows = width, []
        self.sensitive, self.exams, self.exhibits, self.closed = [], [], {}, None

    @property
    def page(self):
        return len(self.rows) // LINES

    def blank(self):
        if self.rows and self.rows[-1] and len(self.rows) % LINES:
            self.rows.append([])

    def room(self, lines):
        """Start a new page rather than strand a heading at the foot of this one."""
        left = LINES - len(self.rows) % LINES
        if left < lines and left != LINES:
            self.rows += [[] for _ in range(left)]

    def paragraph(self, turn, label, label_col, text_col, wrap_col, bold=False):
        lines = _wrap(turn.text, text_col, wrap_col, self.width)
        first = len(self.rows)
        for i, (col, line, _) in enumerate(lines):
            self.rows.append(([(label_col, label, bold)] if i == 0 and label else []) + [(col, line, False)])
        for at, category, value in turn.marks:
            row = first + max((i for i, (_, _, start) in enumerate(lines) if start <= at), default=0)
            self.sensitive.append({"category": category, "value": value, "page": row // LINES, "line": row % LINES + 1})
        for m in _EXHIBIT.finditer(turn.text):
            row = first + max((i for i, (_, _, start) in enumerate(lines) if start <= m.start()), default=0)
            self.exhibits.setdefault(m[1], row // LINES)


def _exam_name(witness_exams, examiner, base):
    """DIRECT for the first examiner, CROSS for the next, REDIRECT and RECROSS as they return."""
    judge = examiner.upper() in {"THE COURT", "THE JUDGE"}
    if base == "B3":
        return "FURTHER EXAMINATION" if examiner in [e for e, _ in witness_exams] else "EXAMINATION"
    if judge:
        return "EXAMINATION"
    counsel = [e for e, n in witness_exams if n != "EXAMINATION"]
    if not counsel:
        return "DIRECT EXAMINATION"
    name = "DIRECT" if examiner == counsel[0] else "CROSS"
    times = counsel.count(examiner)
    if not times:
        return "CROSS-EXAMINATION"
    name = "REDIRECT EXAMINATION" if name == "DIRECT" else "RECROSS-EXAMINATION"
    return name if times == 1 else f"FURTHER {name}"


def _court_body(turns, base, facts, headings):
    body = _Body(COURT_WIDTH)
    if base in {"B1", "B4"}:
        body.rows += [_center(_spaced("PROCEEDINGS"), body.width), []]
    explicit = any(t.kind in {"heading", "by"} for t in turns)
    dot = "" if base == "B4" else "."
    witness = examiner = heading = None
    asked: list = []  # (examiner, examination) for this witness

    def introduce(name):
        body.room(9)
        body.blank()
        body.rows += _centered(name.upper() + ("," if facts.get("sworn") else ""), body.width)
        if facts.get("sworn"):
            body.rows.append([(0, "having been first duly sworn, testified as follows:", False)])
        body.rows.append([])

    for i, turn in enumerate(turns):
        if turn.kind == "heading":
            body.room(5)
            body.blank()
            heading = turn.text.rstrip(".:").upper()
            body.rows.append(_center(heading, body.width))
            body.exams.append({"witness": witness or facts.get("witness") or "", "name": heading, "by": None, "page": (len(body.rows) - 1) // LINES})
            continue
        if turn.kind == "by":
            body.rows.append([(0, turn.text.upper(), True)])
            examiner = _BY.match(turn.text)[1].upper()
            if body.exams and body.exams[-1]["by"] is None:
                body.exams[-1]["by"] = examiner
            continue
        if turn.kind == "action":
            text = action_text(turn.text)
            body.paragraph(replace(turn, text=text), None, 0, 15, 15)
            if re.search(r"adjourn|conclud", text, re.IGNORECASE):
                body.closed = (len(body.rows) - 1) // LINES
            continue
        if turn.role == "Q":
            answer = next((t for t in turns[i + 1:] if t.role == "A"), None)
            named = answer.speaker if answer and answer.speaker and not _GENERIC.match(answer.speaker) else None
            person = named or (facts.get("witness") or None if witness is None else witness)
            if person and (witness is None or person.casefold() != witness.casefold()):
                introduce(person)
                witness, examiner, asked = person, None, []
            asker = (turn.speaker or "").upper()
            if headings and not explicit and asker and asker != examiner:
                name = _exam_name(asked, asker, base)
                same = asked and asked[-1][1] == "EXAMINATION" and len(asked) > 1 and asked[-2][0] == asker and base != "B3"
                body.room(5)
                if same:  # back to the same lawyer after a question from the judge
                    name = asked[-2][1]
                else:
                    body.blank()
                    body.rows.append(_center(name, body.width))
                    body.exams.append({"witness": witness or "", "name": name, "by": asker, "page": (len(body.rows) - 1) // LINES})
                body.rows.append([(0, f"BY {asker}:", True)])
                asked.append((asker, name))
                examiner = asker
        if turn.role in {"Q", "A"}:
            body.paragraph(turn, turn.role + dot, 5, 10, 0)
        else:
            label = f"{turn.speaker.upper()}: " if turn.speaker else ""
            before = len(label)
            text = label + turn.text
            body.paragraph(replace(turn, text=text, marks=[(at + before, *rest) for at, *rest in turn.marks]), None, 0, 15, 0)
    return body


# ---- Front and end pages -------------------------------------------------------------------------------------------


def _sheets(kind, rows, size=SHEET_ROWS):
    while rows and not rows[-1]:
        rows = rows[:-1]
    return [Page(kind, rows[i:i + size]) for i in range(0, len(rows), size)] or [Page(kind, [])]


def _prose(text, indent=6, width=60, col=2):
    lines = textwrap.wrap(text, width, initial_indent=" " * indent, break_on_hyphens=False)
    return [[(col + len(line) - len(line.lstrip()), line.strip(), False)] for line in lines]


def _day(value, style="plain"):
    try:
        day = date.fromisoformat(value or "")
    except ValueError:
        return value or ""
    if style == "legal":
        suffix = "th" if 10 < day.day % 100 < 14 else {1: "st", 2: "nd", 3: "rd"}.get(day.day % 10, "th")
        return f"{day.day}{suffix} day of {day:%B}, {day.year}"
    return f"{day:%B} {day.day}, {day.year}"


def _caption(left, right):
    """Parties on the left, the court on the right, with the traditional column of brackets between."""
    lefts, rights = [], []
    for text, indent in left:
        lefts += [" " * indent + line for line in textwrap.wrap(text, 28 - indent)] or [""]
    for text in right:
        rights += textwrap.wrap(text, 28) or [""]
    rows = []
    for i in range(max(len(lefts), len(rights))):
        row = [(30, ")", False)]
        if i < len(lefts) and lefts[i].strip():
            row.insert(0, (2 + len(lefts[i]) - len(lefts[i].lstrip()), lefts[i].strip(), False))
        if i < len(rights) and rights[i].strip():
            row.append((34, rights[i], False))
        rows.append(row)
    return rows


def _dots(label, page, vol=None, end=48):
    lines = textwrap.wrap(label, end - 6) or [""]
    rows = [[(0, line, False)] for line in lines[:-1]]
    last = lines[-1]
    row = [(0, f"{last} {'.' * (end - len(last) - 1)}", False), (max(50, 53 - len(str(page))), str(page), False)]
    if vol:
        row.append((59, str(vol), False))
    return [*rows, row]


def _pairs(text):
    """Lines written as `name = value`."""
    for line in (text or "").splitlines():
        name, _, value = line.partition("=")
        if name.strip():
            yield name.strip(), value.strip()


class _Front:
    def __init__(self, version, facts, shown):
        self.version, self.facts, self.missing = version, facts, []
        self.base, certificate, _ = VERSIONS[version]
        self.certificate = facts.get("certificate", "none") if certificate == "choice" else certificate
        self.shown = shown

    def get(self, key, upper=False):
        value = self.facts.get(key) or ""
        if not value:
            if key not in self.missing:
                self.missing.append(key)
            return BLANK
        return value.upper() if upper else value

    def role(self, key):
        value = (self.facts.get(key) or "").strip().rstrip(".,")
        return value[:1].upper() + value[1:]

    def _parties(self, end="."):
        first, second = self.role("plaintiff_role"), self.role("defendant_role")
        left = [(self.get("plaintiff", True) + ("," if first else ""), 0)] + ([(first + ",", 8)] if first else [("", 0)])
        left += [("VS.", 0), ("", 0), (self.get("defendant", True) + ("," if second else ""), 0)]
        return left + ([(second + end, 8)] if second else [])

    def _starred(self, *lines):
        stars = _center("  ".join("*" * 12), COURT_WIDTH)
        rows = [stars, []]
        for line in lines:
            rows += _centered(line, COURT_WIDTH)
        return [*rows, [], stars]

    def _facts(self, *items):
        rows = []
        for label, value in items:
            if value:
                rows += [[(2 + len(line) - len(line.lstrip()), line.strip(), False)] for line in textwrap.wrap(f"{label}:  {value}", 60, subsequent_indent="    ")]
        return rows

    def title(self, volume, of):
        w, g = COURT_WIDTH, self.get
        court = lambda: [g("court", True), "", g("district", True), "", g("county", True)]
        if self.base == "B1":
            shorthand = self.certificate == "csr"
            if shorthand:
                rows = [_center("REPORTER'S RECORD", w), _center(f"VOLUME {volume} OF {of} VOLUME{'S' if of > 1 else ''}", w),
                        *_centered("TRIAL COURT CAUSE NO. " + g("cause_no"), w)]
            else:
                rows = [_center("TRANSCRIPTION OF ELECTRONICALLY", w), _center("RECORDED PROCEEDINGS", w)]
                rows += [_center(f"VOLUME {volume} OF {of} VOLUMES", w)] if of > 1 else []
                rows += [[], *_centered("CAUSE NO. " + g("cause_no"), w)]
            rows += [[], [], *_caption(self._parties(), court()), [], [], *self._starred(g("title", True)), [], []]
            if shorthand:
                rows += _prose(
                    f"On the {_day(g('date'), 'legal')}, the following proceedings came on to be heard in the above-entitled and "
                    f"numbered cause before the Honorable {self._judge()}, Judge presiding, held in {g('location')}:", 0)
                rows += [[], *_prose("Proceedings reported by machine shorthand.")]
            else:
                rows += self._facts(("Date of proceedings", _day(g("date"))), ("Location", g("location")),
                                    ("Judge presiding", "Honorable " + self._judge()), ("Method of recording", g("method")))
                rows += [[], *self._facts(("WITNESS", self.facts.get("witness")))]
                if self.certificate == "transcriber":
                    rows += [[], *self._facts(("Transcription prepared by", "court-approved transcriber"))]
        elif self.base == "B2":
            who = g("witness", True)
            rows = [*_centered("CAUSE NO. " + g("cause_no"), w)]
            rows += [_center(f"VOLUME {volume} OF {of} VOLUMES", w)] if of > 1 else []
            rows += [[], [], *_caption(self._parties(), court()), [], []]
            rows += [*self._starred("ORAL DEPOSITION OF", who, _day(g("date")).upper()), [], []]
            times = f", from {self.facts['start_time']} to {self.facts['end_time']}" if self.facts.get("start_time") and self.facts.get("end_time") else ""
            how = f"before {g('signer_name')}, CSR, reported by machine shorthand" if self.certificate == "csr" else f"recorded by {g('method')}"
            rows += _prose(f"ORAL DEPOSITION OF {who}, produced as a witness at the instance of {g('instance_of')}, taken in the "
                           f"above-styled cause on {_day(g('date'))}{times}, {how}, at {g('location')}, pursuant to the Texas "
                           "Rules of Civil Procedure.", 0)
        elif self.base == "B3":
            who = g("witness", True)
            rows = [*_centered(g("title", True), w), _center("OF", w), *_centered(who, w), [], *_centered("Claim No. " + g("claim_no"), w)]
            rows += [_center(f"VOLUME {volume} OF {of} VOLUMES", w)] if of > 1 else []
            rows += [[], [], *_caption([("IN RE:", 0), ("", 0), (who, 0), ("Claimant.", 8)],
                                       [g("claim_subject", True), "", "UNDER POLICY NO.", g("policy_no")]), [], []]
            rows += self._facts(("Date", _day(g("date"))), ("Location", g("location")), ("Taken by", g("taken_by")), ("Method of recording", g("method")))
        else:  # B4
            rows = [_center("UNITED STATES DISTRICT COURT", w), *_centered("FOR THE " + re.sub(r"^FOR THE ", "", g("district", True)), w)]
            rows += _centered(self.facts["division"].upper(), w) if self.facts.get("division") else []
            rows += [[], [], *_caption(self._parties(), [g("action_type"), "", "No. " + g("cause_no")]), [], []]
            for line in ("TRANSCRIPT OF " + re.sub(r"^TRANSCRIPT OF ", "", g("title", True)), "BEFORE THE HONORABLE " + self._judge().upper(),
                         "UNITED STATES DISTRICT JUDGE", _day(g("date")).upper()):
                rows += _centered(line, w)
            rows += [_center(f"VOLUME {volume} OF {of} VOLUMES", w)] if of > 1 else []
            rows += [[], [], [(0, "APPEARANCES:", False)]]
            people = self._people()
            people += [{"side": "Court Reporter:", "text": self.get("signer_name")}]
            for person in people:
                label = person["side"].rstrip(":") + ":"
                lines = [part for line in person["text"].splitlines() for part in textwrap.wrap(line, 33)] or [BLANK]
                if len(label) > 21:
                    rows += [[(5, part, False)] for part in textwrap.wrap(label, 56)]
                    label = ""
                for i, line in enumerate(lines):
                    rows.append(([(5, label, False)] if i == 0 and label else []) + [(28, line, False)])
        return _sheets("title", rows)

    def _judge(self):
        return re.sub(r"^(?:the )?hon(?:orable|\.)?\s+", "", self.get("judge"), flags=re.IGNORECASE)

    def _people(self):
        people = self.facts.get("appearances") or []
        if not people or any(not p["side"] or not p["text"] for p in people):
            self.missing.append("appearances") if "appearances" not in self.missing else None
        return [{"side": p["side"] or "FOR " + BLANK, "text": p["text"] or BLANK} for p in people] or [
            {"side": "FOR " + BLANK, "text": BLANK}
        ]

    def appearances(self):
        rows = [_center(_spaced("APPEARANCES"), COURT_WIDTH), [], []]
        blocks = []
        for person in self._people():
            side = person["side"].upper().rstrip(":") + ":"
            blocks.append([*textwrap.wrap(side, 29), "", *(part for line in person["text"].splitlines()
                           for part in (textwrap.wrap(line, 29, subsequent_indent="  ") or [""]))])
        for i in range(0, len(blocks), 2):
            pair = blocks[i:i + 2]
            height = max(map(len, pair))
            if len(rows) % SHEET_ROWS + height > SHEET_ROWS and height < SHEET_ROWS:
                rows += [[] for _ in range(SHEET_ROWS - len(rows) % SHEET_ROWS)]
            for n in range(height):
                rows.append([(col, block[n], False) for col, block in zip((0, 33), pair, strict=False) if n < len(block) and block[n]])
            rows += [[], []]
        if self.base == "B2":
            rows += [[(0, _spaced("STIPULATIONS"), True)], []]
            rows += _prose(self.facts.get("stipulations") or "None recorded.", 0, 60, 0)
        return _sheets("appearances", rows)

    def index(self, body, page_of, volume_of, end_pages, stipulated_page):
        w, rows, multi = COURT_WIDTH, [], self.base == "B1"
        line = lambda label, n: _dots(label, page_of(n), volume_of(n) if multi else None)
        if self.base == "B2":
            rows += [_center(_spaced("INDEX"), w, True), [], []]
            rows += [*_dots("Appearances", stipulated_page), *_dots("Stipulations", stipulated_page), []]
        else:
            rows += [_center("VOLUME 1", w, True)] if self.base == "B1" else [_center(_spaced("INDEX"), w, True)]
            rows += _centered(self.get("title", True), w, True)
            rows += [[], [(0, _day(self.get("date")).upper(), True), (49, "Page", False), *([(58, "Vol.", False)] if multi else [])], []]
            rows += line("Proceedings", 0)
        if body.exams and self.base == "B2":
            rows.append([(0, "EXAMINATION", True)])
            for exam in body.exams:
                rows += line(exam["name"].title().replace("-E", "-E") + (f" by {_title_case(exam['by'])}" if exam["by"] else ""), exam["page"])
            rows.append([])
        elif body.exams:
            rows += self._witnesses(body.exams, page_of)
        for label, at in _pairs(self.facts.get("extra_index")):
            rows += _dots(label, at or BLANK[:4], None)
        if body.closed is not None and self.base != "B2":
            rows += line("Adjournment", body.closed)
        for label, at in end_pages:
            rows += _dots(label, at, volume_of(None) if multi else None)
        exhibits = self.exhibits(body)
        if exhibits:
            rows += [[], [(0, "EXHIBITS", True)]]
            for number, description, at in exhibits:
                rows += _dots(f"Exhibit {number}  {description}".strip(), page_of(at) if at is not None else "--", None)
        return _sheets("index", rows)

    def exhibits(self, body):
        described = {re.sub(r"^exhibit\s+", "", n, flags=re.IGNORECASE).upper(): d for n, d in _pairs(self.facts.get("exhibits"))}
        found = {n: at for n, at in body.exhibits.items()}
        keys = [*found, *(n for n in described if n not in found)]
        return [(n, described.get(n, ""), found.get(n)) for n in keys]

    def _witnesses(self, exams, page_of):
        columns = [("DIRECT", "Direct"), ("CROSS", "Cross"), ("REDIRECT", "Redirect"), ("RECROSS", "Recross")]
        table: dict = {}
        for exam in exams:
            word = re.sub(r"^FURTHER ", "", exam["name"]).split("-")[0].split(" ")[0]
            table.setdefault(exam["witness"] or "WITNESS", {}).setdefault(word, []).append(str(page_of(exam["page"])))
        used = [(k, v) for k, v in columns if any(k in row for row in table.values())] or [("EXAMINATION", "Page")]
        if any("EXAMINATION" in row for row in table.values()) and ("EXAMINATION", "Page") not in used:
            used.append(("EXAMINATION", "Court"))
        place = [24 + 8 * i for i in range(len(used))]
        rows = [[], [(0, "WITNESSES", True), *((c, name, False) for c, (_, name) in zip(place, used, strict=True))]]
        for name, row in table.items():
            lines = textwrap.wrap(_title_case(name), 22)
            depth = max(len(lines), *(len(row.get(k, [])) for k, _ in used))
            for i in range(depth):
                rows.append([*([(0, lines[i], False)] if i < len(lines) else []),
                             *((c + 1, row[k][i], False) for c, (k, _) in zip(place, used, strict=True) if i < len(row.get(k, [])))])
        return [*rows, []]

    def signature_page(self):
        who, w = self.get("witness", True), COURT_WIDTH
        rule = "____   ____   ____________________   ______________"
        rows = [_center("CHANGES AND SIGNATURE", w, True), []]
        rows += _prose(f"I, {who}, have read the foregoing deposition and hereby affix my signature that same is true and correct, except as noted below:", 0)
        rows += [[], [(2, "PAGE   LINE   CHANGE                 REASON", True)], []]
        for _ in range(10):
            rows += [[(2, rule, False)], []]
        rows += [[], [(26, "_" * 32, False)], *[[(26, line, False)] for line in textwrap.wrap(who, 34)], []]
        rows += _prose(f"SUBSCRIBED AND SWORN TO before me on this ____ day of {BLANK}, 20__.", 0)
        return _sheets("signature", rows)

    def certificate_page(self):
        w, g, kind = COURT_WIDTH, self.get, self.certificate
        if kind == "none":
            return []
        name, sign, year = g("signer_name"), "_" * 30, "20__"
        title = self.facts.get("signer_title") or ""
        if kind == "csr":
            number = [f"{name}, Texas CSR No. {g('signer_number')}", f"Expiration Date: {_day(g('signer_expires'))}"]
            firm = [f"Firm Registration No. {self.facts['signer_firm']}"] if self.facts.get("signer_firm") else []
            if self.base == "B1":
                county = re.sub(r",.*| county\b", "", g("county"), flags=re.IGNORECASE).strip()
                court = f"{_title_case(g('district'))}"
                rows = [_center("REPORTER'S CERTIFICATE", w, True), [], [(0, "THE STATE OF TEXAS", False), (30, ")", False)],
                        [(0, f"COUNTY OF {county.upper()}", False), (30, ")", False)], []]
                rows += _prose(f"I, {name}, {title or 'Official Court Reporter'} in and for the {court}, {_title_case(county)} County, State of Texas, "
                               "do hereby certify that the above and foregoing contains a true and correct transcription of all portions of "
                               "evidence and other proceedings requested in writing by counsel for the parties.")
                rows += [[], *_prose(f"WITNESS MY OFFICIAL HAND this the ____ day of {BLANK}, {year}."), [], []]
                under = [*number, title or "Official Court Reporter", *firm, f"{court}, {_title_case(county)} County, Texas"]
            else:
                rows = [_center("REPORTER'S CERTIFICATION", w, True), *_centered("DEPOSITION OF " + g("witness", True), w, True), []]
                rows += _prose(f"I, {name}, Certified Shorthand Reporter in and for the State of Texas, hereby certify that the witness was duly "
                               "sworn and that the transcript is a true record of the testimony given by the witness.")
                rows += [[], *_prose("I further certify that I am neither counsel for, related to, nor employed by any party, and have no "
                                     "financial interest in the action."), [], []]
                under = [*number, *firm]
            at = 26
        elif kind == "transcriber":
            rows = [_center("CERTIFICATION OF TRANSCRIBER", w, True), []]
            rows += _prose(f"I, {name}, court-approved transcriber, certify that the foregoing is a true and correct transcription, to the best "
                           "of my ability, from the audio recording of the proceedings in the above-entitled matter.")
            rows += [[], *_prose("I further certify that I am neither counsel for, related to, nor employed by any of the parties, and am not "
                                 "financially interested in the outcome."), [], []]
            rows += [[(6, sign, False), (42, "_" * 14, False)], [(6, "Signature of Transcriber", False), (42, "Date", False)], [], []]
            return _sheets("certificate", [*rows, [(6, sign, False)], *[[(6, line, False)] for line in (name, "Approved Transcriber", g("signer_city"))]])
        else:  # federal
            district = _title_case(re.sub(r"^FOR THE ", "", g("district", True)))
            rows = [_center("CERTIFICATE", w, True), []]
            rows += _prose("I certify that the foregoing is a correct transcript from the record of proceedings in the above-entitled matter.")
            rows += [[], []]
            under, at = [name, title or "Official Court Reporter", "United States District Court", district], 26
        rows.append([(at, sign, False)])
        for line in under:
            rows += [[(at, part, False)] for part in textwrap.wrap(line, w - at)]
        return _sheets("certificate", rows)


def _title_case(text):
    small = {"of", "the", "for", "and", "in"}
    words = [w.lower() if w.lower() in small and i else w if re.search(r"\d", w) and not w.isupper() else
             re.sub(r"[A-Za-z]+", lambda m: m[0][:1].upper() + m[0][1:].lower(), w) if w.isupper() and w != BLANK else w
             for i, w in enumerate((text or "").split())]  # fmt: skip
    return re.sub(r"(\d)(St|Nd|Rd|Th)\b", lambda m: m[1] + m[2].lower(), " ".join(words))


def _reference_pages(words, glossary, sensitive, page_of, matter, width):
    rows = [_center("Per-Matter Glossary / Term List", width, True), [], *[[(0, line, False)] for line in textwrap.wrap("Matter: " + matter, width)], []]
    rows += [[(0, "Term heard", True), (24, "Render as / note", True)]]
    for term in glossary:
        left, right = textwrap.wrap(words.fact(term.term), 22), textwrap.wrap(words.fact(term.expansion), width - 24)
        rows += [[(c, col[i], False) for c, col in ((0, left), (24, right)) if i < len(col)] for i in range(max(len(left), len(right), 1))]
    rows += [] if glossary else [[(0, "None recorded", False)]]
    rows += [[], [], [(0, "Sensitive-data index", True)], []]
    if sensitive:
        rows.append([(0, "Page:Line", True), (12, "Type", True), (24, "Item flagged", True)])
        for entry in sensitive:
            value = textwrap.wrap(entry["value"], width - 24) or [""]
            rows.append([(0, f"{page_of(entry['page'])}:{entry['line']}", False), (12, entry["category"], False), (24, value[0], False)])
            rows += [[(24, line, False)] for line in value[1:]]
    else:
        rows.append([(0, "None found", False)])
    return _sheets("reference", rows)


# ---- Whole document ------------------------------------------------------------------------------------------------


def build(turns, version, details=None, *, stamps="off", interval=60, identities=None, redacted=False, glossary=(),
          reference_pages=True, headings=True, volume_pages=0, matter="", signed=None, suppress_unsigned_certificate=False):
    """{'pages', 'volumes', 'missing', 'sensitive_index', 'base'} for one copy of the transcript.

    `signed` is the wording of a certificate somebody has signed. It takes the place of the template's blank one.
    """
    if version not in VERSIONS:
        raise DomainError("Unknown transcript template", code="INVALID_TEMPLATE")
    base = VERSIONS[version][0]
    words = _Words(turns, identities, redacted, clean=version == "V10")
    facts = {k: [{n: words.fact(v) for n, v in p.items()} for p in value] if k == "appearances" else value if k == "sworn" else words.fact(value)
             for k, value in clean_details(details).items()}  # fmt: skip
    shown = [words.shown(t) for t in turns]
    if base == "B5":
        return _plain(shown, version, facts, words, stamps, interval, glossary, reference_pages, matter)
    shown = _merge(_roles(shown, facts.get("witness_speaker")), stamps=stamps, interval=interval, clean=False)
    body = _court_body(shown, base, facts, headings)
    rows = body.rows or [[]]
    sheets = [Page("body", rows[i:i + LINES], numbered=True, ruled=base != "B4") for i in range(0, len(rows), LINES)]
    size = volume_pages if volume_pages and len(sheets) > volume_pages else 0
    count = -(-len(sheets) // size) if size else 1
    volume_of = lambda n: count if n is None else n // size + 1 if size else 1

    front = _Front(version, facts, words)

    def lead(offset, volume=1, end=()):
        pages = front.title(volume, count)
        if base != "B4":
            pages += front.appearances()
        stipulated = len(pages) if base == "B2" else 0
        if base != "B3":
            pages += front.index(body, lambda n: offset + n + 1, volume_of, end, stipulated)
        return pages

    signature = front.signature_page() if base == "B2" else []
    certificate = [] if suppress_unsigned_certificate and not signed else front.certificate_page()
    if signed:
        lines = [part for line in signed for part in (textwrap.wrap(line, COURT_WIDTH) or [""])]
        certificate = _sheets("certificate", [[(0, line, False)] if line else [] for line in lines])

    def ends(offset):
        at, rows = offset + len(sheets) + 1, []
        if signature:
            rows.append(("Changes and Signature", at))
            at += len(signature)
        if certificate:
            name = {"csr": "Reporter's Certification" if base == "B2" else "Reporter's Certificate", "transcriber": "Certification of Transcriber",
                    "federal": "Certificate"}.get(front.certificate, "Certificate")
            rows.append((name, at))
        return rows

    offset = len(lead(0, end=ends(0)))
    first = lead(offset, end=ends(offset))
    page_of = lambda n: offset + n + 1
    back = signature + certificate
    if reference_pages:
        back += _reference_pages(words, glossary, body.sensitive, page_of, words.fact(matter), COURT_WIDTH)
    pages = first + sheets + back
    for number, page in enumerate(pages, 1):
        page.number = number
    volumes = []
    for n in range(count if size else 0):
        chunk = sheets[n * size:(n + 1) * size]
        own = lead(offset, n + 1, ends(offset))
        for number, page in enumerate(own, 1):
            page.number = number
        volumes.append({"number": n + 1, "first_page": chunk[0].number, "last_page": chunk[-1].number,
                        "pages": own + chunk + (back if n == count - 1 else [])})  # fmt: skip
    index = [{"category": e["category"], "page": page_of(e["page"]), "line": e["line"]} for e in body.sensitive]
    return {"pages": pages, "volumes": volumes, "missing": front.missing, "sensitive_index": index, "base": base}


def _plain(shown, version, facts, words, stamps, interval, glossary, reference_pages, matter):
    width = PLAIN_WIDTH
    speakers = list(dict.fromkeys(t.speaker for t in shown if t.speaker and t.kind == "dialogue"))
    missing = [k for k in ("title", "date") if not facts.get(k)]
    rows = [_center("TRANSCRIPT", width, True), *_centered(facts.get("title") or BLANK, width), []]
    style = "clean verbatim (fillers removed)" if version == "V10" else "true verbatim (every word kept)"
    for label, value in (("Date", _day(facts.get("date")) or BLANK), ("Recording length", facts.get("recording_length")),
                         ("Participants", facts.get("participants") or ", ".join(speakers)), ("Style", style)):  # fmt: skip
        if value:
            rows += [[(2, line, False)] for line in textwrap.wrap(f"{label}:  {value}", width - 4, subsequent_indent="    ", drop_whitespace=True)]
    rows += [[], []]
    sensitive = []
    for turn in _merge(shown, stamps=stamps, interval=interval, clean=version == "V10"):
        if turn.kind != "dialogue":
            text, label = action_text(turn.text) if turn.kind == "action" else turn.text, ""
        else:
            text, label = turn.text, f"{turn.speaker or turn.role}:" if turn.speaker or turn.role else ""
        stamp = re.match(r"\[\d\d:\d\d:\d\d\] ", text) if label else None
        if stamp:  # the time goes before the name in this format
            text, label = text[stamp.end():], f"{stamp[0].strip()}  {label}"
        shift = stamp.end() if stamp else 0
        label = label if len(label) <= width - 24 else label[: width - 25] + ":"
        start = max(18, len(label) + 2) if label else 2
        lines = _wrap(text, start, 2, width)
        if len(rows) % PLAIN_ROWS == PLAIN_ROWS - 1:  # never leave a name alone at the foot of a page
            rows.append([])
        first = len(rows)
        for i, (col, line, _) in enumerate(lines):
            rows.append(([(0, label, True)] if i == 0 and label else []) + [(col, line, False)])
        for at, category, value in turn.marks:
            row = first + max((i for i, (_, _, begin) in enumerate(lines) if begin <= at - shift), default=0)
            sensitive.append({"category": category, "value": value, "page": row // PLAIN_ROWS, "line": row % PLAIN_ROWS + 1})
        rows.append([])
    pages = _sheets("plain", rows, PLAIN_ROWS)
    if reference_pages:
        pages += _reference_pages(words, glossary, sensitive, lambda n: n + 1, words.fact(matter), width)
    for number, page in enumerate(pages, 1):
        page.number = number
    index = [{"category": e["category"], "page": e["page"] + 1, "line": e["line"]} for e in sensitive]
    return {"pages": pages, "volumes": [], "missing": missing, "sensitive_index": index, "base": "B5"}
