"""Place timed provider words in worker-created dialogue windows."""

from collections import Counter, defaultdict
from heapq import heappop, heappush

from app.core.adapters.transcription import DraftWord


def align_words(windows, words: list[DraftWord]):
    """Return per-window words, review notes and unassigned words without dropping input."""
    assigned = defaultdict(list)
    notes = defaultdict(list)
    unmatched = []
    ordered = sorted(windows, key=lambda s: (s.start_ms, s.segment_index))
    timed = []
    for i, word in enumerate(words):
        if word.start_ms is None or word.end_ms is None or word.end_ms < word.start_ms:
            unmatched.append((word, "Word has no reliable timestamp"))
            continue
        midpoint = (word.start_ms + word.end_ms) / 2
        timed.append((midpoint, i, word))
    active, ends, cursor = {}, [], 0
    for midpoint, _, word in sorted(timed):
        while cursor < len(ordered) and ordered[cursor].start_ms <= midpoint:
            s = ordered[cursor]
            active[s.id] = s
            heappush(ends, (s.end_ms, s.segment_index, s.id))
            cursor += 1
        while ends and ends[0][0] <= midpoint:
            _, _, sid = heappop(ends)
            active.pop(sid, None)
        candidates = list(active.values())
        if len(candidates) != 1:
            unmatched.append((word, "Overlapping windows" if candidates else "Outside a dialogue window"))
            continue
        seg = candidates[0]
        if seg.text.strip():
            unmatched.append((word, "Window already contains worker text; compare manually"))
            continue
        assigned[seg.id].append(word)
        if word.start_ms < seg.start_ms or word.end_ms > seg.end_ms:
            notes[seg.id].append("Word crosses a segment boundary")
    return assigned, notes, unmatched


def match_voices(windows, assigned) -> dict:
    """Which worker-named speaker each AI voice belongs to: the one whose windows hold most of its words."""
    votes = defaultdict(Counter)
    for seg in windows:
        if seg.speaker_id:
            for word in assigned.get(seg.id, []):
                if word.speaker_label:
                    votes[word.speaker_label][seg.speaker_id] += 1
    return {voice: counted.most_common(1)[0][0] for voice, counted in votes.items()}


def group_unmatched(unmatched, starts, *, pause_ms=2000):
    """Join neighbouring leftover words into passages, so a worker reviews sentences and not single words."""
    groups = []
    timed = lambda w: w.start_ms is not None and w.end_ms is not None  # noqa: E731
    for word, reason in sorted(unmatched, key=lambda u: u[0].start_ms if u[0].start_ms is not None else 0):
        previous = groups[-1][0][-1] if groups else None
        if (
            previous
            and groups[-1][1] == reason
            and previous.speaker_label == word.speaker_label
            and timed(previous) == timed(word)
            and (not timed(word) or (
                word.start_ms - previous.end_ms <= pause_ms
                and not any(previous.start_ms < start <= word.start_ms for start in starts)
            ))
        ):
            groups[-1][0].append(word)
        else:
            groups.append(([word], reason))
    return groups
