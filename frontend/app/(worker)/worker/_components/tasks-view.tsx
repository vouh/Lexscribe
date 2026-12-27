"use client";

import Link from "next/link";
import { useState } from "react";
import type { LucideIcon } from "lucide-react";
import { CalendarClock, Clock3, FileAudio, Inbox, ShieldAlert } from "lucide-react";
import { Badge, Card, EmptyState } from "@/components/ui/primitives";
import { ErrorState, InlineError, LoadingRows } from "@/components/ui/states";
import { workerApi, errorMessage, notifyAssignmentsChanged } from "@/lib/api/worker";
import { caseTypeLabel, dueFmt, statusMeta, transcriptTypeLabel, taskType } from "@/lib/worker-labels";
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
      notifyAssignmentsChanged();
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
        <div className="flex w-full flex-col gap-4">
          {tasks.map((task) => (
            <Card key={task.id} className="flex flex-col gap-3 p-4 sm:flex-row sm:items-stretch sm:justify-between">
              <div className="min-w-0 flex-1 space-y-3">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-xs font-semibold uppercase tracking-wide text-muted capitalize">
                      {taskType(task.role)}
                    </p>
                    <h2 className="mt-1 font-display text-lg font-semibold text-navy">
                      {task.order.matter_name || caseTypeLabel[task.order.case_type]}
                    </h2>
                  </div>
                  <Badge tone={statusMeta[task.status].tone}>
                    {task.status === "offered" && !task.available_to_claim
                      ? "Ready to start"
                      : statusMeta[task.status].label}
                  </Badge>
                </div>

                <div className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
                  <TaskFact icon={FileAudio} label="Format" value={transcriptTypeLabel[task.order.transcript_type]} />
                  <TaskFact icon={Clock3} label="Audio" value={formatDuration(task.audio_seconds)} />
                  <TaskFact icon={CalendarClock} label="Due" value={dueFmt.format(new Date(task.due_at))} />
                  <TaskFact label="Pay" value={formatCurrency(task.estimated_pay, task.pay_currency)} />
                </div>

                <div className="flex flex-wrap gap-2">
                  <Badge tone="neutral">{caseTypeLabel[task.order.case_type]}</Badge>
                  {task.order.ai_authorized ? <Badge tone="info">AI authorized</Badge> : <Badge tone="neutral">Manual only</Badge>}
                  {task.order.certification_required && <Badge tone="info">Certification</Badge>}
                  {task.contains_sensitive && (
                    <Badge tone="warning">
                      <ShieldAlert className="size-3" /> Sensitive
                    </Badge>
                  )}
                </div>
              </div>

              <div className="flex w-full shrink-0 flex-row items-center gap-2 border-t border-line-neutral pt-3 sm:w-[8.5rem] sm:flex-col sm:items-stretch sm:justify-center sm:border-l sm:border-t-0 sm:pl-4 sm:pt-0">
                <Link href={`/worker/tasks/${task.id}`} className={taskBtnNavy}>
                  Learn more
                </Link>
                <TaskAction task={task} onRun={run} />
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
      <p className="flex items-center gap-1 text-xs text-muted">
        {Icon && <Icon className="size-3.5" />} {label}
      </p>
      <p className="mt-0.5 truncate font-semibold text-navy">{value}</p>
    </div>
  );
}

const taskBtnBase =
  "inline-flex h-8 w-full items-center justify-center rounded-btn px-2.5 text-[11px] font-semibold transition-colors";
const taskBtnNavy = `${taskBtnBase} bg-navy text-white hover:bg-navy/90`;
const taskBtnAmber = `${taskBtnBase} bg-amber text-on-accent hover:bg-amber-hover`;

function TaskAction({
  task,
  onRun,
}: {
  task: Assignment;
  onRun: (action: () => Promise<Assignment>) => Promise<void>;
}) {
  // Flow: Claim → waiting approval → Start task → Continue task (only after started).
  if (task.available_to_claim) {
    return (
      <button type="button" className={taskBtnAmber} onClick={() => onRun(() => workerApi.claimTask(task.id))}>
        {task.role === "proofreader" ? "Claim proofreading" : "Claim"}
      </button>
    );
  }
  if (task.status === "waiting_approval") {
    return <span className="text-center text-[11px] font-semibold text-warning-ink">Waiting for admin</span>;
  }
  if (task.status === "offered") {
    return (
      <button type="button" className={taskBtnAmber} onClick={() => onRun(() => workerApi.accept(task.id))}>
        {task.role === "proofreader" ? "Start proofreading" : "Start task"}
      </button>
    );
  }
  if (task.status === "in_progress" || task.status === "returned") {
    return (
      <Link href={`/worker/workspace?assignment=${task.id}`} className={taskBtnAmber}>
        {task.role === "proofreader" ? "Continue proofreading" : "Continue task"}
      </Link>
    );
  }
  return <span className="text-center text-[11px] text-muted">Closed</span>;
}
