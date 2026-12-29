"""The worked examples behind the transcript template resources, from the template catalog in docs/formal."""

from functools import lru_cache
from pathlib import Path

import pymupdf

from app.core.errors import NotFound

_FILE = Path(__file__).with_name("template_examples.pdf")  # Catalog pages 9 to 41.
_FIRST = 9
_PAGES = {
    "V1": (9, 11, 12, 13, 14), "V2": (10, 11, 12, 13, 15), "V3": (10, 11, 12, 13),
    "V4": (18, 19, 20, 21, 22, 23), "V5": (18, 19, 20, 21, 22, 15), "V6": (18, 19, 20, 21, 22),
    "V7": (25, 26, 27, 28), "V8": (30, 31, 32), "V9": (34,), "V10": (35,),
    "initials": (37,), "timestamps": (38,), "redacted": (39,), "glossary": (41,),
}  # fmt: skip


@lru_cache(maxsize=len(_PAGES))
def _pdf(key: str) -> bytes:
    with pymupdf.open(_FILE) as doc:
        doc.select([page - _FIRST for page in _PAGES[key]])
        return doc.tobytes(garbage=4, deflate=True)


def pdf(key: str) -> bytes:
    if key not in _PAGES:
        raise NotFound("Template not found")
    return _pdf(key)
