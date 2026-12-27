import { Check } from "lucide-react";
import type { Segment } from "@/lib/api/worker-types";
import { cn } from "@/lib/utils";

const STEPS = ["Mark segments", "Set speakers", "Add the words", "Check against audio", "Independent review", "Client documents"];

/** What still blocks AI: it only fills in segments whose speaker is known. */
export function aiBlockedBy(segments: Segment[]): string | null {
  const skeleton = segments.filter((s) => s.segment_type === "dialogue" && ["manual", "aligned"].includes(s.source));
  if (!skeleton.length) return "Mark the speaker changes first. AI then fills in the words.";
  const unnamed = skeleton.filter((s) => !s.speaker_id).length;
  return unnamed ? `Choose the speaker for ${unnamed} segment${unnamed === 1 ? "" : "s"} first.` : null;
}

function currentStep(segments: Segment[], reviewing: boolean): number {
  if (reviewing) return 4;
  if (!segments.length) return 0;
  if (segments.some((s) => s.segment_type === "dialogue" && !s.speaker_id)) return 1;
  if (segments.some((s) => !s.text.trim())) return 2;
  return 3;
}

/** Where this transcript is in the segment-first workflow. */
export function WorkflowSteps({ segments, reviewing }: { segments: Segment[]; reviewing: boolean }) {
  const current = currentStep(segments, reviewing);
  return (
    <ol aria-label="Transcription steps" className="grid grid-cols-2 gap-x-4 gap-y-3 rounded-card border border-line bg-surface px-4 py-3 sm:grid-cols-3 xl:grid-cols-6">
      {STEPS.map((label, i) => (
        <li key={label} aria-current={i === current ? "step" : undefined} className="flex items-center gap-2 text-xs">
          <span aria-hidden className={cn("grid size-6 shrink-0 place-items-center rounded-full border font-semibold",
            i < current ? "border-success-ink bg-success-tint text-success-ink" : i === current ? "border-amber bg-amber text-on-accent" : "border-line text-muted")}>
            {i < current ? <Check className="size-3.5" /> : i + 1}
          </span>
          <span className={i === current ? "font-semibold text-navy" : "text-muted"}>{label}{i < current && <span className="sr-only"> (done)</span>}</span>
        </li>
      ))}
    </ol>
  );
}
