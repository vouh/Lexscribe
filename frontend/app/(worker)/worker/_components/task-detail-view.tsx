"use client";

import Link from "next/link";
import { useState } from "react";
import type { LucideIcon } from "lucide-react";
import { ArrowLeft, CalendarClock, Clock3, FileAudio, ShieldCheck } from "lucide-react";
import { Badge, Button, Card, CardTitle } from "@/components/ui/primitives";
import { ErrorState, InlineError, LoadingCard } from "@/components/ui/states";
import { TermList } from "@/features/editor/glossary-panel";
import { errorMessage, workerApi } from "@/lib/api/worker";
import { caseTypeLabel, dueFmt, statusMeta, transcriptTypeLabel } from "@/lib/worker-labels";
import { formatCurrency, formatDuration } from "@/lib/utils";
import { useResource } from "@/lib/api/use-resource";

export function TaskDetailView({ taskId }: { taskId: string }) {
  const { data, error, loading, reload, setData } = useResource(() => workerApi.task(taskId), [taskId]);
  const [actionError, setActionError] = useState<string | null>(null);

  async function run(action: () => ReturnType<typeof workerApi.claimTask>) {
    setActionError(null);
    try {
      setData(await action());
    } catch (err) {
      setActionError(errorMessage(err));
    }
  }

  if (loading && !data) return <LoadingCard rows={5} />;
  if (error || !data) return <ErrorState error={error} onRetry={reload} />;

  return (
    <div className="space-y-6">
      <Link href="/worker/tasks" className="inline-flex items-center gap-2 text-sm font-semibold text-violet hover:underline">
        <ArrowLeft className="size-4" /> Back to tasks
      </Link>
      <InlineError message={actionError} />
      <Card>
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="eyebrow">{data.order.reference} · {data.role}</p>
            <h1 className="font-display text-2xl font-bold text-navy">
              {data.order.matter_name || caseTypeLabel[data.order.case_type]}
            </h1>
            <p className="mt-1 text-sm text-muted">{caseTypeLabel[data.order.case_type]} transcription task</p>
          </div>
          <Badge tone={statusMeta[data.status].tone}>{statusMeta[data.status].label}</Badge>
        </div>
        <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <DetailFact icon={FileAudio} label="Transcript format" value={transcriptTypeLabel[data.order.transcript_type]} />
          <DetailFact icon={Clock3} label="Recording length" value={formatDuration(data.audio_seconds)} />
          <DetailFact icon={CalendarClock} label="Due" value={dueFmt.format(new Date(data.due_at))} />
          <DetailFact label="Estimated pay" value={formatCurrency(data.estimated_pay, data.pay_currency)} />
        </div>
      </Card>
      <Card>
        <CardTitle>Task requirements</CardTitle>
        <dl className="grid gap-4 text-sm sm:grid-cols-2">
          <DetailRow label="Transcript style" value={data.order.verbatim_mode === "true" ? "True verbatim" : "Clean verbatim"} />
          <DetailRow label="Delivery speed" value={data.order.delivery_tier.replaceAll("_", " ")} />
          <DetailRow label="Timestamps" value={data.order.timestamps_required ? "Required" : "Not required"} />
          <DetailRow label="Certification" value={data.order.certification_required ? "Required" : "Not required"} />
          <DetailRow label="Redacted copy" value={data.order.redacted_copy_required ? "Required" : "Not required"} />
          <DetailRow label="AI draft" value={data.order.ai_authorized ? "Authorized" : "Not authorized"} />
        </dl>
        {data.contains_sensitive && (
          <p className="mt-5 flex items-center gap-2 rounded-btn bg-warning-tint px-4 py-3 text-sm text-warning-ink">
            <ShieldCheck className="size-4" /> This matter contains sensitive information. Follow the confidentiality requirements.
          </p>
        )}
        <div className="mt-6 flex justify-end">
          {data.available_to_claim ? (
            <Button onClick={() => run(() => workerApi.claimTask(data.id))}>Claim task</Button>
          ) : data.status === "waiting_approval" ? (
            <Button disabled>Waiting for admin approval</Button>
          ) : data.status === "offered" ? (
            <Button onClick={() => run(() => workerApi.accept(data.id))}>Start task</Button>
          ) : data.status === "in_progress" || data.status === "returned" ? (
            <Link href={`/worker/workspace?assignment=${data.id}`} className="rounded-btn bg-amber px-5 py-3 text-sm font-semibold text-on-accent">
              Open transcript editor
            </Link>
          ) : null}
        </div>
      </Card>

      <Card>
        <CardTitle>Matter glossary</CardTitle>
        <p className="mb-4 text-sm text-muted">
          Confirmed spellings for this case — names, places, and exhibits. Use these while you work the transcript.
        </p>
        <TermList key={data.id} assignmentId={data.id} />
      </Card>
    </div>
  );
}

function DetailFact({ icon: Icon, label, value }: { icon?: LucideIcon; label: string; value: string }) {
  return <div><p className="flex items-center gap-1 text-xs text-muted">{Icon && <Icon className="size-3.5" />}{label}</p><p className="mt-1 font-semibold text-navy">{value}</p></div>;
}

function DetailRow({ label, value }: { label: string; value: string }) {
  return <div><dt className="text-xs text-muted">{label}</dt><dd className="mt-1 font-medium capitalize text-navy">{value}</dd></div>;
}
