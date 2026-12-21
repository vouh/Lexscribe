"""Formatting for explicitly identified transcript actions."""

ACTION_PHRASES = {
    "witness_sworn": "(The witness was sworn.)",
    "witness_excused": "(The witness was excused.)",
    "exhibit_marked": "(Exhibit [number] marked.)",
    "exhibit_admitted": "(Exhibit [number] admitted.)",
    "off_record": "(Discussion off the record.)",
    "jury_present": "(Jury present.)",
    "jury_excused": "(Jury excused.)",
    "recess": "(Recess from [time] to [time].)",
    "concluded": "(Proceedings concluded at [time].)",
    "sustained": "(Objection sustained.)",
    "overruled": "(Objection overruled.)",
    "stricken": "(Testimony stricken.)",
    "other": "",
}


def action_text(text: str) -> str:
    text = text.strip()
    if text.startswith("(") and text.endswith(")"):
        text = text[1:-1].strip()
    if not text:
        return ""
    return f"({text[0].upper()}{text[1:]})"
