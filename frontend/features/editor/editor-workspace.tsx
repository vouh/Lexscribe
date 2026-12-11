"use client";

/**
 * Transcript editor workspace — Owner: Dev 2 (Kibiru).
 *
 * Layout scaffold only. Planned build-out (Charter §3.2):
 *  - Replace the segment list with a Tiptap/ProseMirror editor (speaker-turn blocks, timestamps)
 *  - Wire the <audio> element to R2 presigned URLs and sync segment seek by start_ms
 *  - Autosave → PATCH /api/v1/worker/segments/{id}; inline {{SENS:*}} tags → tag harvester
 */

import { useState } from "react";
import { Pause, Play, Rewind, FastForward, Save, Send, ShieldAlert } from "lucide-react";
import { Badge, Card, CardTitle } from "@/components/ui/primitives";
import { cn } from "@/lib/utils";

const CONFIDENCE_THRESHOLD = 0.85; // segments below this are flagged for human review

const demoSegments = [
  { id: 1, start: "00:00:04", speaker: "THE COURT", text: "We're on the record in cause number 2026-CV-0412.", confidence: 0.97 },
  { id: 2, start: "00:00:11", speaker: "MR. OTIENO", text: "Your Honor, counsel for the plaintiff is present.", confidence: 0.93 },
  { id: 3, start: "00:00:17", speaker: "MS. WANJIKU", text: "And for the defense, Your Honor — Faith Achieng'.", confidence: 0.71 },
  { id: 4, start: "00:00:24", speaker: "THE COURT", text: "Witness, please state your date of birth for the record.", confidence: 0.95 },
  { id: 5, start: "00:00:29", speaker: "WITNESS", text: "{{SENS:DOB}} March fourth, nineteen eighty-two.", confidence: 0.62 },
];

const shortcuts = [
  ["Esc", "Play / pause"],
  ["F7", "Rewind 3s"],
  ["F8", "Forward 3s"],
  ["Ctrl + ↑ / ↓", "Playback speed"],
  ["Ctrl + Shift + S", "Insert sensitive tag"],
];

export function EditorWorkspace() {
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(1);

  return (
    <div className="grid gap-6 xl:grid-cols-[1fr_320px]">
      <div className="space-y-6">
        <Card className="flex flex-wrap items-center gap-4">
          <button
            type="button"
            onClick={() => setPlaying((p) => !p)}
            aria-label={playing ? "Pause" : "Play"}
            className="grid size-12 place-items-center rounded-pill bg-coral text-white hover:opacity-90"
          >
            {playing ? <Pause className="size-5 fill-current" /> : <Play className="size-5 fill-current" />}
          </button>
          <button type="button" aria-label="Rewind 3 seconds" className="text-navy hover:text-violet">
            <Rewind className="size-5" />
          </button>
          <button type="button" aria-label="Forward 3 seconds" className="text-navy hover:text-violet">
            <FastForward className="size-5" />
          </button>
          <div className="h-2 min-w-40 flex-1 rounded-pill bg-line-neutral">
            <div className="h-full w-1/4 rounded-pill bg-amber" />
          </div>
          <span className="font-mono text-sm text-navy">00:15:32 / 01:02:00</span>
          <select
            aria-label="Playback speed"
            value={speed}
            onChange={(e) => setSpeed(Number(e.target.value))}
            className="rounded-btn border border-line bg-surface px-2 py-1.5 text-sm text-navy"
          >
            {[0.5, 0.75, 1, 1.25, 1.5, 2].map((s) => (
              <option key={s} value={s}>
                {s}×
              </option>
            ))}
          </select>
        </Card>

        <Card>
          <CardTitle
            action={
              <div className="flex gap-2">
                <button className="inline-flex items-center gap-2 rounded-btn border border-line px-3 py-2 text-sm font-semibold text-navy hover:bg-cream">
                  <Save className="size-4" /> Saved
                </button>
                <button className="inline-flex items-center gap-2 rounded-btn bg-amber px-3 py-2 text-sm font-semibold text-on-accent hover:bg-amber-hover">
                  <Send className="size-4" /> Submit to QA
                </button>
              </div>
            }
          >
            AI Draft — LS-2026-1047
          </CardTitle>
          <p className="mb-4 text-sm text-muted">
            Segments below {CONFIDENCE_THRESHOLD * 100}% confidence are highlighted. AI drafts are never final. You verify
            every line against the audio.
          </p>
          <ol className="divide-y divide-line-neutral">
            {demoSegments.map((s) => {
              const low = s.confidence < CONFIDENCE_THRESHOLD;
              return (
                <li key={s.id} className={cn("grid grid-cols-[80px_120px_1fr] gap-3 py-3 text-[15px]", low && "bg-warning-tint/60")}>
                  <button className="pl-2 text-left font-mono text-xs text-violet hover:underline">{s.start}</button>
                  <span className="font-semibold text-navy">{s.speaker}:</span>
                  <span className="text-navy-soft">
                    {s.text.split(/(\{\{SENS:[A-Z]+\}\})/).map((part, i) =>
                      part.startsWith("{{SENS") ? (
                        <span key={i} className="mr-1 inline-flex items-center gap-1 rounded-md bg-error-tint px-1.5 text-xs font-semibold text-error">
                          <ShieldAlert className="size-3" />
                          {part.slice(7, -2)}
                        </span>
                      ) : (
                        part
                      ),
                    )}
                    {low && <span className="ml-2 text-xs font-semibold text-warning-ink">{Math.round(s.confidence * 100)}%</span>}
                  </span>
                </li>
              );
            })}
          </ol>
        </Card>
      </div>

      <div className="space-y-6">
        <Card>
          <CardTitle>Order Details</CardTitle>
          <dl className="grid grid-cols-2 gap-y-2 text-sm">
            <dt className="text-muted">Format</dt>
            <dd className="text-navy">Texas UFM</dd>
            <dt className="text-muted">Verbatim</dt>
            <dd className="text-navy">True verbatim</dd>
            <dt className="text-muted">Certified</dt>
            <dd className="text-navy">Yes</dd>
            <dt className="text-muted">Sensitive</dt>
            <dd>
              <Badge tone="error">Contains PII</Badge>
            </dd>
          </dl>
        </Card>
        <Card id="shortcuts">
          <CardTitle>Shortcuts</CardTitle>
          <ul className="space-y-2 text-sm">
            {shortcuts.map(([k, v]) => (
              <li key={k} className="flex justify-between gap-2">
                <kbd className="rounded-md bg-cream px-2 py-0.5 font-mono text-xs text-navy">{k}</kbd>
                <span className="text-navy-soft">{v}</span>
              </li>
            ))}
          </ul>
        </Card>
      </div>
    </div>
  );
}
