"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { qaAnalysisApi } from "@/lib/api/qa-analysis";
import { FinalApproval } from "@/components/production/final-approval";
import { DocumentFile, OriginalFiles, WorkNotes } from "@/components/production/document-files";
import { workApi } from "@/lib/api/work";
import { useResource } from "@/lib/api/use-resource";
import { Badge, Card } from "@/components/ui/primitives";
import { ErrorCard, LoadingCard } from "@/components/ui/states";
import { MediaPlayer } from "@/features/editor/media-player";
import { formatMs } from "@/features/editor/time";
import { words } from "@/lib/order-labels";

export function QaTaskReview({ taskId }: { taskId: string }) {
  const router = useRouter();
  const { data, error, loading, reload } = useResource(() => qaAnalysisApi.review(taskId), [taskId]);
  if (loading && !data) return <LoadingCard rows={6} />;
  if (error || !data) return <ErrorCard error={error} onRetry={reload} />;
  const { task, workspace } = data;
  const quality = task.quality;
  const speakers = new Map(workspace.speakers.map((speaker) => [speaker.id, speaker.display_name || `Speaker ${speaker.label}`]));
  return <div className="space-y-4">
    <Link href="/admin/qa" className="text-sm font-semibold text-violet">Back to QA Analysis</Link>
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div><h2 className="text-lg font-semibold text-navy">{task.name}</h2><p className="text-xs text-muted">{task.reference} · {task.worker || "Unassigned"}</p></div>
      <Link href={`/admin/orders/${task.order_id}`} className="text-sm font-semibold text-violet">Order details</Link>
    </div>
    {task.document_work ? <DocumentReview taskId={taskId} /> : <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_300px]">
      <div className="min-w-0 space-y-4">
        <MediaPlayer media={workspace.media} onTime={() => undefined} title={task.name} />
        <Card><h3 className="mb-3 font-semibold text-navy">Transcript</h3>
          {!workspace.segments.length ? <p className="text-sm text-muted">No transcript available</p> :
            <ol className="divide-y divide-line-neutral">{workspace.segments.map((segment) => <li key={segment.id} className="flex gap-3 py-3 text-sm text-navy">
              <span className="shrink-0 font-mono text-xs text-muted">{formatMs(segment.start_ms)}</span>
              <p className="whitespace-pre-wrap break-words">{segment.speaker_id && <strong className="mr-2">{speakers.get(segment.speaker_id)}</strong>}{segment.text}</p>
            </li>)}</ol>}
        </Card>
      </div>
      <aside className="space-y-4">
        <Card><h3 className="mb-3 font-semibold text-navy">Quality</h3>
          <p className="text-2xl font-semibold text-navy">{quality?.score != null ? `${quality.score.toFixed(1)} / 100` : "Not scored"}</p>
          {quality && <>
            <div className="my-3"><Badge tone={!quality.current ? "warning" : quality.outcome === "pass" ? "success" : "error"}>{!quality.current ? "Previous version" : words(quality.outcome)}</Badge></div>
            <dl className="space-y-2 text-sm text-navy">{(["accuracy", "formatting", "verification", "first_pass"] as const).map((key) =>
              <div key={key} className="flex justify-between gap-2"><dt>{words(key)}</dt><dd>{quality[key] ?? "—"}</dd></div>)}</dl>
            {!!quality.critical_errors && <p className="mt-3 text-sm text-error">{quality.critical_errors} critical errors</p>}
            {!!Object.keys(quality.errors).length && <ul className="mt-3 space-y-1 text-xs text-muted">{Object.entries(quality.errors).map(([key, count]) => <li key={key}>{words(key)}: {count}</li>)}</ul>}
            {quality.notes && <p className="mt-3 whitespace-pre-wrap text-sm text-navy">{quality.notes}</p>}
          </>}
          {!!task.flags && <p className="mt-3 text-sm text-warning-ink">{task.flags} flagged segments</p>}
        </Card>
        <Card><h3 className="mb-3 font-semibold text-navy">Format check</h3>
          {!task.format_check ? <p className="text-sm text-muted">Not checked</p> : <>
            <Badge tone={!task.format_check.current || !task.format_check.ok ? "warning" : "success"}>{!task.format_check.current ? "Previous version" : task.format_check.ok ? "Passed" : "Needs changes"}</Badge>
            {!!task.format_check.issues.length && <ul className="mt-3 list-disc space-y-1 pl-4 text-xs text-muted">{task.format_check.issues.map((issue, index) => <li key={index}>{issue.message}</li>)}</ul>}
          </>}
        </Card>
      </aside>
    </div>}
    {task.can_finalize && <FinalApproval taskId={taskId} onDone={() => router.push("/admin/qa")} />}
  </div>;
}

/** The finished file next to the client's original. */
function DocumentReview({ taskId }: { taskId: string }) {
  const { data, error, loading, reload } = useResource(() => workApi.brief(taskId), [taskId]);
  if (loading && !data) return <LoadingCard rows={4} />;
  if (error || !data) return <ErrorCard error={error} onRetry={reload} />;
  return <div className="space-y-4">
    <WorkNotes brief={data} />
    <Card><h3 className="mb-3 font-semibold text-navy">Finished document</h3>
      {!data.finished.length ? <p className="text-sm text-muted">Nothing uploaded yet</p> : <ul className="divide-y divide-line-neutral text-sm text-navy">
        {data.finished.map((file) => <DocumentFile key={file.format} path={`/work/${taskId}/finished/${file.format}`} title={file.name} format={file.format} size={file.size_bytes} saveAs={file.name} />)}
      </ul>}
    </Card>
    <Card><h3 className="mb-3 font-semibold text-navy">Original</h3><OriginalFiles taskId={taskId} brief={data} /></Card>
  </div>;
}
