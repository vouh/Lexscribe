"""Place timed provider words in worker-created dialogue windows."""

from collections import defaultdict
from heapq import heappop, heappush

from app.core.adapters.transcription import DraftWord


def align_words(windows, words: list[DraftWord], speaker_labels: dict):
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
        if word.speaker_label and seg.speaker_id and word.speaker_label != speaker_labels.get(seg.speaker_id):
            notes[seg.id].append("Check speaker attribution")
    return assigned, notes, unmatched
