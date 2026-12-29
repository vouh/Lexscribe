"""Smoother wording for the analytics findings, using Google's Gemini.

Our own code does all the maths and decides what each finding says. Google only gets sentences whose amounts and names
are replaced by markers such as {collected}, and an answer is used only if every marker comes back in the same order.
"""

import json
import logging
import re

import httpx

from app.core.config import get_settings

log = logging.getLogger(__name__)
_URL = "https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent"
_MARKER = re.compile(r"\{[a-z_]+\}")
_cache: dict[str, str] = {}  # The sentences repeat from day to day, so few need a new request.
_PROMPT = (
    "You edit short notes for the owner of a small transcription business. Rewrite each note in clear, simple English, "
    "in one to three short sentences. Keep the meaning exactly: never add facts, causes, advice or numbers, and never "
    "turn a rise into a fall. Text in curly braces, such as {collected}, stands for a value: copy every one "
    "unchanged and in the same order, and keep the words directly before and after it, because the value may be a phrase "
    "such as '3 orders are'. Answer only with a JSON object that maps each given id to its rewritten note.\n\n"
)


def available() -> bool:
    return bool(get_settings().google_ai_api_key)


def _safe(original: str, answer) -> bool:
    if not isinstance(answer, str) or not answer.strip() or len(answer) > 2 * len(original) + 80:
        return False
    if _MARKER.findall(answer) != _MARKER.findall(original):
        return False
    rest = _MARKER.sub("", answer)
    return "{" not in rest and "}" not in rest and set(re.findall(r"\d+", rest)) <= set(re.findall(r"\d+", original))


def improve(templates: dict[str, str]) -> dict[str, str]:
    """Better sentences by id. Any that could not be improved safely are left out."""
    if not available():
        return {}
    settings = get_settings()
    wanted = {key: text for key, text in templates.items() if text not in _cache}
    if wanted:
        try:
            response = httpx.post(
                _URL.format(model=settings.google_ai_model),
                headers={"x-goog-api-key": settings.google_ai_api_key},
                json={"contents": [{"role": "user", "parts": [{"text": _PROMPT + json.dumps(wanted)}]}]},
                timeout=httpx.Timeout(15, connect=5),
            )
            response.raise_for_status()
            parts = response.json()["candidates"][0]["content"]["parts"]
            text = "".join(p.get("text", "") for p in parts if not p.get("thought"))
            answers = json.loads(text[text.index("{") : text.rindex("}") + 1])
        except httpx.HTTPStatusError as error:
            log.warning("Wording request refused with status %s", error.response.status_code)
            answers = {}
        except (httpx.HTTPError, ValueError, KeyError, IndexError, TypeError, AttributeError) as error:
            log.warning("Wording request failed: %s", type(error).__name__)
            answers = {}
        if not isinstance(answers, dict):
            answers = {}
        if len(_cache) > 500:
            _cache.clear()
        for key, original in wanted.items():
            if _safe(original, answers.get(key)):
                _cache[original] = answers[key].strip()
    return {key: _cache[text] for key, text in templates.items() if text in _cache}
