"use client";

import { FormEvent, useState } from "react";
import { DashboardModal } from "@/components/ui/dashboard-modal";
import { Button } from "@/components/ui/primitives";
import { InlineError } from "@/components/ui/states";
import { adminApi, type AssessmentSet } from "@/lib/api/admin";
import { errorMessage } from "@/lib/api/worker";
import { SettingsFields, settingsProblem } from "./settings-fields";

/** Change an assessment's settings without opening its questions. Works while it is active. */
export function SettingsDialog({ set, onClose, onSaved }: { set: AssessmentSet; onClose: () => void; onSaved: () => void }) {
  const [form, setForm] = useState(set);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  async function save(e: FormEvent) {
    e.preventDefault();
    const wrong = settingsProblem(form);
    if (wrong) return setFailure(wrong);
    setBusy(true); setFailure(null);
    try { await adminApi.updateAssessment(set.id, { ...form, title: form.title.trim(), max_attempts: form.allow_retakes ? form.max_attempts : 1 }); onSaved(); }
    catch (cause) { setFailure(errorMessage(cause)); setBusy(false); }
  }
  return (
    <DashboardModal title="Assessment settings" onClose={onClose}>
      <form onSubmit={save} noValidate className="space-y-5">
        <SettingsFields form={form} onChange={(patch) => setForm((f) => ({ ...f, ...patch }))} />
        {set.is_active && <p className="text-sm text-muted">This assessment is active, so changes apply to workers straight away.</p>}
        <InlineError message={failure} />
        <div className="flex justify-end gap-3 border-t border-line-neutral pt-5">
          <Button type="button" variant="secondary" disabled={busy} onClick={onClose}>Cancel</Button>
          <Button type="submit" disabled={busy}>{busy ? "Saving…" : "Save settings"}</Button>
        </div>
      </form>
    </DashboardModal>
  );
}
