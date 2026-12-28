"use client";

import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, Headphones, ListChecks, PenLine } from "lucide-react";
import { DashboardModal } from "@/components/ui/dashboard-modal";
import { Button } from "@/components/ui/primitives";
import { InlineError } from "@/components/ui/states";
import { ASSESSMENT_KINDS, adminApi, type AssessmentSet } from "@/lib/api/admin";
import { errorMessage } from "@/lib/api/worker";
import { SettingsFields, settingsProblem, type AssessmentSettings } from "./settings-fields";

type Kind = AssessmentSet["assessment_type"];
const KINDS: { kind: Kind; icon: typeof ListChecks; note: string }[] = [
  { kind: "mcq", icon: ListChecks, note: "Workers pick the right answer. Marked automatically." },
  { kind: "audio", icon: Headphones, note: "Workers transcribe or proofread a recording. You mark it." },
  { kind: "written", icon: PenLine, note: "Workers type their answers. You mark them." },
];
const START: AssessmentSettings = {
  title: "", category: "training", instructions: "", passing_score_pct: 70, is_compulsory: false,
  is_timed: false, time_limit_minutes: null, allow_retakes: true, max_attempts: 3,
};

/** First the type, which can't be changed later, then the settings. Questions come next, in the builder. */
export function NewAssessment({ onClose }: { onClose: () => void }) {
  const router = useRouter();
  const [kind, setKind] = useState<Kind | null>(null);
  const [form, setForm] = useState(START);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  async function create(e: FormEvent) {
    e.preventDefault();
    if (!kind) return;
    const wrong = settingsProblem(form);
    if (wrong) return setFailure(wrong);
    setBusy(true); setFailure(null);
    try {
      const made = await adminApi.createAssessment({ ...form, title: form.title.trim(), description: "", assessment_type: kind, is_active: false });
      router.push(`/admin/assessments/${made.id}`);
      onClose();
    } catch (cause) { setFailure(errorMessage(cause)); setBusy(false); }
  }

  return (
    <DashboardModal title="New assessment" onClose={onClose}>
      {!kind ? (
        <div className="space-y-4 pb-4">
          <h3 className="font-display text-xl font-semibold">What type of assessment is it?</h3>
          <div className="grid gap-4 md:grid-cols-3">
            {KINDS.map(({ kind: value, icon: Icon, note }) => (
              <button key={value} type="button" onClick={() => setKind(value)}
                className="flex flex-col items-start gap-3 rounded-card border border-line p-6 text-left transition-colors hover:border-amber hover:bg-amber/10 focus-visible:outline-2 focus-visible:outline-violet">
                <span className="grid size-12 place-items-center rounded-btn bg-cream"><Icon className="size-6" aria-hidden /></span>
                <span className="text-base font-semibold">{ASSESSMENT_KINDS[value]}</span>
                <span className="text-sm text-muted">{note}</span>
              </button>
            ))}
          </div>
        </div>
      ) : (
        <form onSubmit={create} noValidate className="space-y-5">
          <h3 className="font-display text-xl font-semibold">{ASSESSMENT_KINDS[kind]} settings</h3>
          <SettingsFields form={form} onChange={(patch) => setForm((f) => ({ ...f, ...patch }))} />
          <InlineError message={failure} />
          <div className="flex justify-between gap-3 border-t border-line-neutral pt-5">
            <Button type="button" variant="secondary" disabled={busy} onClick={() => { setFailure(null); setKind(null); }}><ArrowLeft className="size-4" aria-hidden />Change type</Button>
            <Button type="submit" disabled={busy}>{busy ? "Creating…" : "Create and add questions"}</Button>
          </div>
        </form>
      )}
    </DashboardModal>
  );
}
