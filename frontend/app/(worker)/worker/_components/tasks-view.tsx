"use client";

import Link from "next/link";
import { useState } from "react";
import type { LucideIcon } from "lucide-react";
import { CalendarClock, Clock3, FileAudio, Inbox, ShieldAlert } from "lucide-react";
import { Badge, Button, Card, EmptyState } from "@/components/ui/primitives";
import { ErrorState, InlineError, LoadingRows } from "@/components/ui/states";
import { workerApi, errorMessage } from "@/lib/api/worker";
import { caseTypeLabel, dueFmt, statusMeta, transcriptTypeLabel } from "@/lib/worker-labels";
import { formatCurrency, formatDuration } from "@/lib/utils";
import type { Assignment } from "@/lib/api/worker-types";
import { useResource } from "@/lib/api/use-resource";

export function TasksView() {
  const { data, error, loading, reload, setData } = useResource(() => workerApi.tasks());
  const [actionError, setActionError] = useState<string | null>(null);

  async function run(action: () => Promise<Assignment>) {
    setActionError(null);
    try {
      const updated = await action();
      setData((current) => current?.map((row) => (row.id === updated.id ? updated : row)) ?? [updated]);
    } catch (err) {
      setActionError(errorMessage(err));
    }
  }

  const tasks = data ?? [];
  return (
    <div className="space-y-5">
      <InlineError message={actionError} />
      {loading && !data ? (
        <LoadingRows rows={6} />
      ) : error ? (
        <ErrorState error={error} onRetry={reload} />
      ) : tasks.length === 0 ? (
        <Card>
          <EmptyState
            icon={Inbox}
            title="No tasks available yet"
            description="New transcription and review tasks will appear here when an administrator publishes them."
          />
        </Card>
      ) : (
        <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
          {tasks.map((task) => (
            <Card key={task.id} className="flex flex-col gap-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wide text-muted">
                    {task.order.reference} · {task.role}
                  </p>
                  <h2 className="mt-1 font-display text-lg font-semibold text-navy">
                    {task.order.matter_name || caseTypeLabel[task.order.case_type]}
                  </h2>
                </div>
                <Badge tone={statusMeta[task.status].tone}>{statusMeta[task.status].label}</Badge>
              </div>

              <div className="grid grid-cols-2 gap-3 text-sm">
                <TaskFact icon={FileAudio} label="Format" value={transcriptTypeLabel[task.order.transcript_type]} />
                <TaskFact icon={Clock3} label="Audio" value={formatDuration(task.audio_seconds)} />
                <TaskFact icon={CalendarClock} label="Due" value={dueFmt.format(new Date(task.due_at))} />
                <TaskFact label="Pay" value={formatCurrency(task.estimated_pay, task.pay_currency)} />
              </div>

              <div className="flex flex-wrap gap-2">
                <Badge tone="neutral">{caseTypeLabel[task.order.case_type]}</Badge>
                {task.order.certification_required && <Badge tone="info">Certification required</Badge>}
                {task.contains_sensitive && <Badge tone="warning"><ShieldAlert className="size-3" /> Sensitive</Badge>}
              </div>

              <div className="mt-auto flex items-center gap-3 border-t border-line-neutral pt-4">
                <Link
                  href={`/worker/tasks/${task.id}`}
                  className="text-sm font-semibold text-violet hover:underline"
                >
                  Learn more
                </Link>
                <div className="ml-auto">
                  {task.available_to_claim ? (
                    <Button onClick={() => run(() => workerApi.claimTask(task.id))}>Claim task</Button>
                  ) : task.status === "waiting_approval" ? (
                    <span className="text-sm font-semibold text-warning-ink">Waiting for admin</span>
                  ) : task.status === "offered" ? (
                    <Button onClick={() => run(() => workerApi.accept(task.id))}>Start task</Button>
                  ) : task.status === "in_progress" || task.status === "returned" ? (
                    <Link
                      href={`/worker/workspace?assignment=${task.id}`}
                      className="inline-flex rounded-btn bg-amber px-4 py-2.5 text-sm font-semibold text-on-accent hover:bg-amber-hover"
                    >
                      Open editor
                    </Link>
                  ) : (
                    <span className="text-sm text-muted">Task closed</span>
                  )}
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}

function TaskFact({ icon: Icon, label, value }: { icon?: LucideIcon; label: string; value: string }) {
  return (
    <div className="min-w-0">
      <p className="flex items-center gap-1 text-xs text-muted">{Icon && <Icon className="size-3.5" />} {label}</p>
      <p className="mt-0.5 truncate font-semibold text-navy">{value}</p>
    </div>
  );
}
