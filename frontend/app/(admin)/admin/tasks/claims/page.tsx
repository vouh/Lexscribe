"use client";

import Link from "next/link";
import { useState } from "react";
import { Check, Hand } from "lucide-react";
import { Badge, Button, Card, EmptyState } from "@/components/ui/primitives";
import { ErrorCard, InlineError, LoadingCard } from "@/components/ui/states";
import { adminApi, type ClaimedTask, type TaskClaimant } from "@/lib/api/admin";
import { notifyClaimsChanged, useClaimCount } from "@/lib/api/use-claim-count";
import { useResource } from "@/lib/api/use-resource";
import { errorMessage } from "@/lib/api/worker";
import { formatCurrency } from "@/lib/utils";
import { caseTypeLabel, taskType } from "@/lib/worker-labels";
import { TaskTabs } from "../_components/task-tabs";

const when = (value: string) => new Date(value).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });

/** Workers asking for open tasks. Approving one turns the others down. */
export default function TaskClaimsPage() {
  const count = useClaimCount();
  // A new claim changes the count, which loads the list again.
  const { data, error, loading, reload } = useResource(adminApi.taskClaims, [count]);
  const [busy, setBusy] = useState<string | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);

  async function answer(task: ClaimedTask, person: TaskClaimant, approve: boolean) {
    setBusy(`${task.id}:${person.id}`); setFailure(null); setDone(null);
    try {
      await (approve ? adminApi.approveTaskClaim : adminApi.rejectTaskClaim)(task.id, person.id);
      setDone(approve ? `${task.order.matter_name || "Task"} given to ${person.name}.` : `${person.name}'s claim on ${task.order.matter_name || "Task"} was rejected.`);
    } catch (cause) { setFailure(errorMessage(cause)); }
    finally { setBusy(null); reload(); notifyClaimsChanged(); }
  }

  return (
    <div className="space-y-6">
      <TaskTabs claims={count} />
      <InlineError message={failure} />
      {done && <p role="status" className="flex items-center gap-2 rounded-btn bg-success-tint px-4 py-3 text-sm text-success-ink"><Check className="size-4" aria-hidden />{done}</p>}
      {loading && !data ? <LoadingCard rows={5} /> : error ? <ErrorCard error={error} onRetry={reload} /> : !data?.length ? (
        <Card><EmptyState icon={Hand} title="No claims waiting" description="When an expert asks for an open task, it shows here for you to approve." /></Card>
      ) : data.map((task) => (
        <Card key={task.id}>
          <div className="flex flex-wrap items-start justify-between gap-3 text-navy">
            <div className="min-w-0">
              <h2 className="font-semibold break-words">{task.order.matter_name || caseTypeLabel[task.order.case_type]}</h2>
              <p className="mt-1 text-xs text-muted"><Link href={`/admin/orders/${task.order.id}`} className="font-semibold text-violet hover:underline">{task.order.matter_name || "Task"}</Link> · {taskType(task.role)} · Due {when(task.due_at)}</p>
            </div>
            <p className="font-semibold">{formatCurrency(task.estimated_pay, task.pay_currency)}</p>
          </div>
          {task.claims.length > 1 && <p className="mt-3 text-xs text-muted">Approving one expert turns the others down.</p>}
          <ul className="mt-3 divide-y divide-line-neutral border-t border-line-neutral text-sm text-navy">
            {task.claims.map((person) => {
              const working = busy === `${task.id}:${person.id}`;
              return (
                <li key={person.id} className="flex flex-wrap items-center gap-3 py-3 last:pb-0">
                  <div className="min-w-0 flex-1 basis-56">
                    <p className="font-semibold break-words">{person.name}</p>
                    <p className="text-xs break-words text-muted">{person.email} · Asked {when(person.claimed_at)}</p>
                    <p className="mt-1 text-xs text-muted">{person.quality === null ? "No quality score yet" : `Quality ${person.quality.toFixed(1)} from ${person.scored_jobs} ${person.scored_jobs === 1 ? "job" : "jobs"}`} · {person.active_tasks} active {person.active_tasks === 1 ? "task" : "tasks"}</p>
                    {person.blockers.length > 0 && <div className="mt-2 space-y-1"><Badge tone="warning">Can&apos;t take this task now</Badge>{person.blockers.map((reason) => <p key={reason} className="text-xs text-warning-ink">{reason}</p>)}</div>}
                  </div>
                  <div className="flex gap-2">
                    <Button variant="secondary" disabled={busy !== null} aria-label={`Reject ${person.name}`} onClick={() => void answer(task, person, false)}>Reject</Button>
                    <Button disabled={busy !== null || person.blockers.length > 0} aria-label={`Approve ${person.name}`} onClick={() => void answer(task, person, true)}>{working ? "Saving…" : "Approve"}</Button>
                  </div>
                </li>
              );
            })}
          </ul>
        </Card>
      ))}
    </div>
  );
}
