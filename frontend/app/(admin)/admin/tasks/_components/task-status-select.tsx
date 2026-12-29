"use client";

import { useState } from "react";
import { InlineError } from "@/components/ui/states";
import { useConfirm } from "@/components/ui/confirm-modal-provider";
import { adminApi, type TaskStatusChoice, type TaskStatusChoices } from "@/lib/api/admin";
import { errorMessage } from "@/lib/api/worker";
import { useCan } from "@/lib/auth/access";

/** Steps that take work away, vouch for it or finish it are confirmed first. */
const CONFIRM: Partial<Record<TaskStatusChoice, { message: string; confirmLabel: string }>> = {
  open: { message: "Any expert on this task loses it, and all eligible experts can claim it. The saved transcript is kept.", confirmLabel: "Open to claim" },
  assigned: { message: "The expert loses access until they press Start again. The saved transcript is kept.", confirmLabel: "Change status" },
  submitted_qa: { message: "This submits the transcript for the expert. Only continue if the full recording was played and checked.", confirmLabel: "Send to QA" },
  completed: { message: "This approves the final transcript and records expert pay. It can't be changed back here. The client gets it when you push it.", confirmLabel: "Complete" },
};

export function TaskStatusSelect({ taskId, status, onChanged }: { taskId: string; status: TaskStatusChoices; onChanged: () => void }) {
  const confirm = useConfirm();
  const can = useCan();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function change(value: TaskStatusChoice) {
    const ask = CONFIRM[value];
    if (ask && !await confirm({ title: "Change status?", ...ask })) return;
    setBusy(true); setError(null);
    try { await adminApi.setTaskStatus(taskId, value); onChanged(); }
    catch (cause) { setError(errorMessage(cause)); }
    finally { setBusy(false); }
  }

  const listed = status.options.some((option) => option.value === status.current);
  return <div className="min-w-0">
    <select aria-label="Task status" value={status.current} disabled={busy || !can("tasks.edit")} onChange={(event) => void change(event.target.value as TaskStatusChoice)}
      className="max-w-full rounded-btn border border-line bg-surface px-3 py-2 text-sm font-semibold text-navy disabled:opacity-60">
      {!listed && <option value={status.current}>{status.current === "unpublished" ? "Unpublished" : "Declined"}</option>}
      {status.options.map((option) => <option key={option.value} value={option.value} disabled={!!option.blocked || (option.value === "completed" && !can("qa.approve"))}>
        {option.label}{option.blocked ? ` (${option.blocked})` : ""}
      </option>)}
    </select>
    <InlineError message={error} />
  </div>;
}
