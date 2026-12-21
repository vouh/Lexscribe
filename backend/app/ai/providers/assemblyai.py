"""AssemblyAI adapter (external API). Requires the `ai` extra: pip install -e ".[ai]"."""

from __future__ import annotations

import re
from pathlib import Path

from app.core.adapters.transcription import DraftResult, DraftSegment, DraftWord
from app.core.config import get_settings

# Target chunk length when building timed segments from words / plain text.
_CHUNK_MS = 6_000


class AssemblyAIAdapter:
    name = "assemblyai-universal"
    self_hosted = False

    def __init__(self) -> None:
        import assemblyai as aai  # optional dependency, imported only when this model is used

        key = get_settings().assemblyai_api_key
        if not key:
            raise RuntimeError("ASSEMBLYAI_API_KEY is not set (put it in backend/.env.local)")
        aai.settings.api_key = key
        self._aai = aai

    def transcribe(self, media_url: str, *, speakers_expected: int | None = None) -> DraftResult:
        """Transcribe a public URL or a local file path (SDK uploads local files)."""
        aai = self._aai
        source: str | Path = media_url
        if not str(media_url).startswith(("http://", "https://")):
            path = Path(media_url)
            if not path.is_file():
                raise RuntimeError(f"Audio file not found: {path}")
            source = path

        config_kwargs: dict = {
            "speech_models": ["universal-3-5-pro", "universal-2"],
            "speaker_labels": True,
            "language_detection": True,
        }
        if speakers_expected is not None:
            config_kwargs["speakers_expected"] = speakers_expected
        config = aai.TranscriptionConfig(**config_kwargs)

        transcript = aai.Transcriber().transcribe(source, config=config)
        if transcript.status == aai.TranscriptStatus.error:
            raise RuntimeError(f"AssemblyAI failed: {transcript.error}")

        duration_ms = _audio_duration_ms(transcript)
        utterances = list(transcript.utterances or [])
        if utterances:
            segments = [
                DraftSegment(
                    start_ms=int(u.start or 0),
                    end_ms=max(int(u.end or 0), int(u.start or 0) + 1),
                    speaker_label=u.speaker or "A",
                    text=(u.text or "").strip(),
                    confidence=float(u.confidence) if u.confidence is not None else None,
                )
                for u in utterances
                if (u.text or "").strip()
            ]
        else:
            words = list(getattr(transcript, "words", None) or [])
            text = (transcript.text or "").strip()
            if words:
                segments = _segments_from_words(words)
            elif text:
                segments = _segments_from_text(text, duration_ms)
            else:
                segments = []

        if segments and duration_ms > 0 and segments[-1].end_ms <= segments[-1].start_ms:
            last = segments[-1]
            segments[-1] = DraftSegment(
                start_ms=last.start_ms,
                end_ms=duration_ms,
                speaker_label=last.speaker_label,
                text=last.text,
                confidence=last.confidence,
            )

        raw_words = list(getattr(transcript, "words", None) or [])
        words = [
            DraftWord(
                start_ms=int(w.start) if getattr(w, "start", None) is not None else None,
                end_ms=int(w.end) if getattr(w, "end", None) is not None else None,
                speaker_label=getattr(w, "speaker", None),
                text=str(getattr(w, "text", "") or "").strip(),
                confidence=float(w.confidence) if getattr(w, "confidence", None) is not None else None,
            )
            for w in raw_words if str(getattr(w, "text", "") or "").strip()
        ]
        return DraftResult(model=self.name, segments=segments, words=words or None,
                           timing_estimated=not utterances and not words and bool(segments))


def _audio_duration_ms(transcript: object) -> int:
    raw = getattr(transcript, "audio_duration", None)
    if raw is None:
        return 0
    try:
        # AssemblyAI returns seconds (float); be tolerant of ms-sized ints.
        value = float(raw)
    except (TypeError, ValueError):
        return 0
    if value > 10_000:
        return int(value)
    return int(value * 1000)


def _segments_from_words(words: list) -> list[DraftSegment]:
    """Group timed words into ~6s speaker turns so the editor gets real start–end ranges."""
    chunks: list[DraftSegment] = []
    buf: list[object] = []
    chunk_start: int | None = None
    speaker = "A"

    def flush() -> None:
        nonlocal buf, chunk_start, speaker
        if not buf or chunk_start is None:
            buf = []
            chunk_start = None
            return
        text = " ".join(str(getattr(w, "text", "") or "").strip() for w in buf).strip()
        end = int(getattr(buf[-1], "end", chunk_start) or chunk_start)
        if text:
            chunks.append(
                DraftSegment(
                    start_ms=chunk_start,
                    end_ms=max(end, chunk_start + 1),
                    speaker_label=speaker,
                    text=text,
                    confidence=_avg_confidence(buf),
                )
            )
        buf = []
        chunk_start = None

    for word in words:
        text = str(getattr(word, "text", "") or "").strip()
        if not text:
            continue
        start = int(getattr(word, "start", 0) or 0)
        end = int(getattr(word, "end", start) or start)
        label = getattr(word, "speaker", None) or speaker
        if chunk_start is None:
            chunk_start = start
            speaker = label
        # New chunk on speaker change or when the window exceeds ~6 seconds.
        if label != speaker or (end - chunk_start) >= _CHUNK_MS:
            flush()
            chunk_start = start
            speaker = label
        buf.append(word)

    flush()
    return chunks


def _segments_from_text(text: str, duration_ms: int) -> list[DraftSegment]:
    """Split plain transcript text into timed chunks when the API returns no word timings."""
    sentences = [s.strip() for s in re.split(r"(?<=[.!?])\s+", text) if s.strip()]
    if not sentences:
        sentences = [text]
    total = max(duration_ms, len(sentences) * 1000)
    # Aim for ~6s windows by grouping short sentences.
    groups: list[str] = []
    current: list[str] = []
    chars = 0
    target_chars = max(40, int(len(text) * (_CHUNK_MS / total)) if total else 80)
    for sentence in sentences:
        current.append(sentence)
        chars += len(sentence)
        if chars >= target_chars:
            groups.append(" ".join(current))
            current = []
            chars = 0
    if current:
        groups.append(" ".join(current))

    weights = [max(len(g), 1) for g in groups]
    weight_sum = sum(weights)
    segments: list[DraftSegment] = []
    cursor = 0
    for i, group in enumerate(groups):
        span = max(1, int(total * (weights[i] / weight_sum)))
        end = total if i == len(groups) - 1 else min(total, cursor + span)
        segments.append(
            DraftSegment(
                start_ms=cursor,
                end_ms=max(end, cursor + 1),
                speaker_label="A",
                text=group,
                confidence=None,
            )
        )
        cursor = end
    return segments


def _avg_confidence(words: list[object]) -> float | None:
    values = []
    for word in words:
        conf = getattr(word, "confidence", None)
        if conf is not None:
            try:
                values.append(float(conf))
            except (TypeError, ValueError):
                pass
    if not values:
        return None
    return sum(values) / len(values)
