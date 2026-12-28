"use client";

import Link from "next/link";
import { useState } from "react";
import type { LucideIcon } from "lucide-react";
import { ArrowLeft, CalendarClock, Clock3, FileAudio, ShieldCheck, X } from "lucide-react";
import { Badge, Button, Card, CardTitle } from "@/components/ui/primitives";
import { ErrorState, InlineError, LoadingCard } from "@/components/ui/states";
import { TermList } from "@/features/editor/glossary-panel";
import { errorMessage, notifyAssignmentsChanged, workerApi } from "@/lib/api/worker";
import type { Assignment } from "@/lib/api/worker-types";
import { caseTypeLabel, dueFmt, statusMeta, transcriptTypeLabel, taskType } from "@/lib/worker-labels";
import { formatCurrency, formatDuration } from "@/lib/utils";
import { useResource } from "@/lib/api/use-resource";

export function TaskDetailView({ taskId }: { taskId: string }) {
  const { data, error, loading, reload, setData } = useResource(() => workerApi.task(taskId), [taskId]);
  const [actionError, setActionError] = useState<string | null>(null);
  const [previewHtml, setPreviewHtml] = useState<string | null>(null);
  const [previewBusy, setPreviewBusy] = useState(false);

  async function run(action: () => Promise<Assignment>) {
    setActionError(null);
    try {
      setData(await action());
      notifyAssignmentsChanged();
    } catch (err) {
      setActionError(errorMessage(err));
    }
  }

  async function openPreview() {
    setActionError(null);
    setPreviewBusy(true);
    try {
      const preview = await workerApi.preview(taskId, data?.order.timestamps_required ?? true);
      setPreviewHtml(preview.html);
    } catch (err) {
      setActionError(errorMessage(err));
    } finally {
      setPreviewBusy(false);
    }
  }

  if (loading && !data) return <LoadingCard rows={5} />;
  if (error || !data) return <ErrorState error={error} onRetry={reload} />;

  const formatProfile = data.format_profile;

  return (
    <div className="w-full space-y-6">
      <Link href="/worker/tasks" className="inline-flex items-center gap-2 text-sm font-semibold text-violet hover:underline">
        <ArrowLeft className="size-4" /> Back to tasks
      </Link>
      <InlineError message={actionError} />

      <Card>
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-muted capitalize">
              {taskType(data.role)}
            </p>
            <h1 className="font-display text-2xl font-bold text-navy">
              {data.order.matter_name || caseTypeLabel[data.order.case_type]}
            </h1>
            <p className="mt-1 text-sm text-muted">
              {caseTypeLabel[data.order.case_type]} {taskType(data.role).toLowerCase()} task
            </p>
          </div>
          <Badge tone={statusMeta[data.status].tone}>
            {data.status === "offered" && !data.available_to_claim
              ? "Ready to start"
              : statusMeta[data.status].label}
          </Badge>
        </div>
        <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <DetailFact icon={FileAudio} label="Transcript format" value={transcriptTypeLabel[data.order.transcript_type]} />
          <DetailFact icon={Clock3} label={data.document_work ? "Work" : "Recording length"} value={data.document_work ? "PDF or Word document" : formatDuration(data.audio_seconds)} />
          <DetailFact icon={CalendarClock} label="Due" value={dueFmt.format(new Date(data.due_at))} />
          <DetailFact label="Estimated pay" value={formatCurrency(data.estimated_pay, data.pay_currency)} />
        </div>
        <div className="mt-6 flex flex-wrap justify-end gap-3">
          <PrimaryAction data={data} onRun={run} />
        </div>
      </Card>

      {data.document_work && <Card><p className="text-sm text-navy">Download the client&apos;s document, correct it in Word or your PDF editor, then upload the finished file. The client gets that exact file.</p></Card>}
      {formatProfile && !data.document_work && (
        <Card>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="text-xs font-semibold uppercase tracking-wide text-muted">Format profile</p>
              <h2 className="mt-1 font-display text-lg font-semibold text-navy">{formatProfile.label}</h2>
              <p className="mt-1 text-sm text-navy-soft">
                Verbatim: {formatProfile.verbatim_mode === "clean" ? "Clean" : "True"} · {formatProfile.lines_per_page}{" "}
                lines/page
              </p>
              <ul className="mt-2 list-disc space-y-1 pl-5 text-xs text-muted">
                {(formatProfile.guidance || []).slice(0, 3).map((line) => (
                  <li key={line}>{line}</li>
                ))}
              </ul>
            </div>
            {(data.status === "in_progress" || data.status === "returned" || data.status === "submitted_qa") && (
              <Button type="button" variant="secondary" disabled={previewBusy} onClick={() => void openPreview()}>
                {previewBusy ? "Loading…" : "Preview pages"}
              </Button>
            )}
          </div>
        </Card>
      )}

      {!data.document_work && <Card>
        <CardTitle>Task requirements</CardTitle>
        <dl className="grid gap-4 text-sm sm:grid-cols-2">
          <DetailRow label="Transcript style" value={data.order.verbatim_mode === "true" ? "True verbatim" : "Clean verbatim"} />
          <DetailRow label="Delivery speed" value={data.order.delivery_tier.replaceAll("_", " ")} />
          <DetailRow label="Timestamps" value={data.order.timestamps_required ? "Required" : "Not required"} />
          <DetailRow label="Certification" value={data.order.certification_required ? "Required" : "Not required"} />
          <DetailRow label="Redacted copy" value={data.order.redacted_copy_required ? "Required" : "Not required"} />
          <DetailRow label="AI draft" value={data.order.ai_authorized ? "Authorized" : "Not authorized"} />
          <DetailRow label="External AI" value={data.order.external_ai_authorized ? "Allowed" : "Self-hosted only"} />
        </dl>
        {data.contains_sensitive && (
          <p className="mt-5 flex items-center gap-2 rounded-btn bg-warning-tint px-4 py-3 text-sm text-warning-ink">
            <ShieldCheck className="size-4" /> This matter contains sensitive information. Follow the confidentiality requirements.
          </p>
        )}
        <p className="mt-4 text-sm text-muted">
          Model selection and AI / manual transcription run in the transcript editor after you start or continue the task.
        </p>
      </Card>}

      <Card>
        <CardTitle>Matter glossary</CardTitle>
        <TermList key={data.id} assignmentId={data.id} />
      </Card>

      {previewHtml && (
        <div
          className="fixed inset-0 z-[100] grid place-items-center bg-navy/55 p-4 backdrop-blur-sm"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setPreviewHtml(null);
          }}
        >
          <section className="flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-card border border-line bg-surface shadow-2xl">
            <div className="flex items-center justify-between border-b border-line-neutral px-4 py-3">
              <h2 className="font-display text-lg font-semibold text-navy">Formatted preview</h2>
              <button
                type="button"
                className="rounded-full p-2 text-muted hover:bg-cream"
                onClick={() => setPreviewHtml(null)}
                aria-label="Close preview"
              >
                <X className="size-4" />
              </button>
            </div>
            <iframe title="Transcript preview" className="min-h-0 w-full flex-1 bg-cream" srcDoc={previewHtml} />
          </section>
        </div>
      )}
    </div>
  );
}

function PrimaryAction({
  data,
  onRun,
}: {
  data: Assignment;
  onRun: (action: () => Promise<Assignment>) => Promise<void>;
}) {
  // Flow: Claim → waiting approval → Start task → Continue task (only after started).
  if (data.available_to_claim) {
    return <Button onClick={() => onRun(() => workerApi.claimTask(data.id))}>Claim</Button>;
  }
  if (data.status === "waiting_approval") {
    return <Button disabled>Waiting for admin approval</Button>;
  }
  if (data.status === "offered") {
    return <Button onClick={() => onRun(() => workerApi.accept(data.id))}>
      {data.role === "proofreader" ? "Start proofreading" : "Start task"}
    </Button>;
  }
  if (data.status === "in_progress" || data.status === "returned") {
    return (
      <Link href={`/worker/workspace?assignment=${data.id}`} className="rounded-btn bg-amber px-5 py-3 text-sm font-semibold text-on-accent">
        {data.role === "proofreader" ? "Continue proofreading" : "Continue task"}
      </Link>
    );
  }
  return null;
}

function DetailFact({ icon: Icon, label, value }: { icon?: LucideIcon; label: string; value: string }) {
  return (
    <div>
      <p className="flex items-center gap-1 text-xs text-muted">
        {Icon && <Icon className="size-3.5" />}
        {label}
      </p>
      <p className="mt-1 font-semibold text-navy">{value}</p>
    </div>
  );
}

function DetailRow({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-xs text-muted">{label}</dt>
      <dd className="mt-1 font-medium capitalize text-navy">{value}</dd>
    </div>
  );
}
