"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useState } from "react";
import { ArrowLeft } from "lucide-react";
import { Button, Card } from "@/components/ui/primitives";
import { ErrorCard, LoadingCard } from "@/components/ui/states";
import { DocumentViewer } from "@/components/documents/document-viewer";
import { adminApi } from "@/lib/api/admin";
import { resolveMediaUrl } from "@/lib/api/client";
import { useResource } from "@/lib/api/use-resource";
import { caseTypeLabel, taskType, transcriptTypeLabel } from "@/lib/worker-labels";
import { dateTime } from "@/lib/order-labels";
import { formatCurrency } from "@/lib/utils";
import { formatMs } from "@/features/editor/time";
import { TaskActionsDialog } from "../../_components/task-dialogs";
import { TaskStatusSelect } from "../../_components/task-status-select";

export default function TaskDetailsPage() {
  const { taskId } = useParams<{ taskId: string }>();
  const { data, error, loading, reload } = useResource(() => adminApi.taskDetails(taskId), [taskId]);
  const [actionsOpen, setActionsOpen] = useState(false);
  const [documentOpen, setDocumentOpen] = useState(false);
  if (loading && !data) return <LoadingCard rows={5} />;
  if (error || !data) return <ErrorCard error={error} onRetry={reload} />;
  const { task, media, segments } = data;
  const title = task.order.matter_name || caseTypeLabel[task.order.case_type];
  const latest = task.deliveries?.[0];
  const facts = [
    ["Owner", task.client_name || "—"],
    ["Assigned to", task.worker_name || task.worker_email || "Unassigned"],
    ["Type", taskType(task.role)],
    ["Format", transcriptTypeLabel[task.order.transcript_type]],
    ["Case", caseTypeLabel[task.order.case_type]],
    ["Due", dateTime(task.due_at)],
    ["Pay", formatCurrency(task.estimated_pay, task.pay_currency)],
  ];
  const recordings = media.recordings?.length ? media.recordings : [
    { id: "recording", url: media.url, mime_type: media.mime_type, available: media.available },
  ];
  return <div className="w-full min-w-0 space-y-4">
    <Link href="/admin/tasks" className="inline-flex items-center gap-1.5 text-sm text-muted hover:text-navy">
      <ArrowLeft className="size-4" aria-hidden />Tasks
    </Link>
    <Card className="space-y-4 p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="mt-1 break-words font-display text-xl font-semibold text-navy">{title}</h1>
        </div>
        <div className="flex items-center gap-3"><TaskStatusSelect taskId={task.id} status={data.status} onChanged={reload} />
          <Button className="px-4 py-2" onClick={() => setActionsOpen(true)}>Actions</Button>
        </div>
      </div>
      <dl className="grid grid-cols-2 gap-x-5 gap-y-3 border-t border-line-neutral pt-4 text-sm text-navy sm:grid-cols-3 xl:grid-cols-4">
        {facts.map(([label, value]) => <div key={label} className="min-w-0">
          <dt className="text-xs text-muted">{label}</dt><dd className="mt-0.5 break-words font-medium">{value}</dd>
        </div>)}
      </dl>
    </Card>
    <Card className="space-y-3 p-4">
      <div className="flex items-center justify-between gap-3">
        <h2 className="font-semibold text-navy">Audio</h2>
        <button type="button" disabled={loading} onClick={reload} className="text-xs font-semibold text-violet disabled:opacity-50">Refresh audio</button>
      </div>
      {recordings.map((recording, i) => <Recording key={`${recording.id}-${recording.url}`} url={recording.available ? recording.url : null}
        video={recording.mime_type?.startsWith("video/") ?? false} label={recordings.length > 1 ? `Recording ${i + 1}` : "Recording"} />)}
    </Card>
    <Card className="p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-semibold text-navy">Transcript</h2>
        {latest && <Button variant="secondary" className="px-3 py-2" onClick={() => setDocumentOpen(true)}>View document</Button>}
      </div>
      {segments.length ? <ol className="divide-y divide-line-neutral">
        {segments.map((segment) => <li key={segment.id} className="flex gap-3 py-3 text-sm first:pt-0 last:pb-0">
          <span className="shrink-0 pt-0.5 font-mono text-xs text-muted">{formatMs(segment.start_ms)}</span>
          <div className="min-w-0 text-navy">{segment.speaker && <p className="mb-1 text-xs font-semibold">{segment.speaker}</p>}
            <p className="whitespace-pre-wrap break-words leading-relaxed">{segment.text || "—"}</p>
          </div>
        </li>)}
      </ol> : <p className="text-sm text-muted">{latest ? "Document ready." : "No transcript yet."}</p>}
    </Card>
    {actionsOpen && <TaskActionsDialog task={task} onClose={() => setActionsOpen(false)} onUpdated={reload} onStageChanged={reload} />}
    {documentOpen && latest && <DocumentViewer orderId={task.order.id} reference={task.order.reference} title={title} delivery={latest} onClose={() => setDocumentOpen(false)} />}
  </div>;
}

function Recording({ url, video, label }: { url: string | null; video: boolean; label: string }) {
  const [failed, setFailed] = useState(false);
  const src = resolveMediaUrl(url);
  return <div className="space-y-2">
    {label !== "Recording" && <p className="text-xs text-muted">{label}</p>}
    {src && !failed ? video ?
      <video controls preload="metadata" aria-label={label} src={src} onError={() => setFailed(true)} className="max-h-80 w-full rounded-btn bg-black" /> :
      <audio controls preload="metadata" aria-label={label} src={src} onError={() => setFailed(true)} className="h-10 w-full" /> :
      <p role="status" className="text-sm text-muted">{failed ? "Audio could not load. Refresh audio to try again." : "No audio available."}</p>}
  </div>;
}
