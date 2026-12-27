"use client";

import { useEffect, useState } from "react";
import { workerApi, type CoverageGap } from "@/lib/api/worker";
import { formatMs } from "./time";

/** Stretches of the recording without a segment. Someone must listen to them before the transcript moves on. */
export function CoverageGaps({ assignmentId, version, confirmed, onConfirm, onFound, onListen }: {
  assignmentId: string;
  /** Changes when the segments change, so the list is read again. */
  version: string;
  confirmed: boolean;
  onConfirm: (value: boolean) => void;
  onFound: (count: number) => void;
  onListen: (ms: number) => void;
}) {
  const [gaps, setGaps] = useState<CoverageGap[]>([]);

  useEffect(() => {
    let stopped = false;
    workerApi.formatLint(assignmentId)
      .then((lint) => { if (!stopped) { setGaps(lint.gaps); onFound(lint.gaps.length); } })
      .catch(() => undefined); // the server checks again when the transcript is sent
    return () => { stopped = true; };
  }, [assignmentId, version, onFound]);

  if (!gaps.length) return null;
  return (
    <div className="space-y-2 rounded-btn border border-amber bg-cream px-3 py-2 text-xs text-navy">
      <p className="font-semibold">{gaps.length === 1 ? "1 part" : `${gaps.length} parts`} of the recording {gaps.length === 1 ? "has" : "have"} no segment</p>
      <ul className="flex max-h-24 flex-wrap gap-2 overflow-y-auto">
        {gaps.map((gap) => (
          <li key={gap.start_ms}>
            <button type="button" onClick={() => onListen(gap.start_ms)} aria-label={`Listen from ${formatMs(gap.start_ms)} to ${formatMs(gap.end_ms)}`}
              className="rounded-btn border border-line bg-surface px-2 py-1 font-mono hover:border-violet">{formatMs(gap.start_ms)} – {formatMs(gap.end_ms)}</button>
          </li>
        ))}
      </ul>
      <label className="flex items-center gap-2 font-medium">
        <input type="checkbox" checked={confirmed} onChange={(e) => onConfirm(e.target.checked)} className="size-3.5 accent-navy" />
        I listened to these parts and there is nothing to transcribe
      </label>
    </div>
  );
}
