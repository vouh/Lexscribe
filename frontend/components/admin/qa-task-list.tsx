"use client";

import Link from "next/link";
import { useState } from "react";
import { ClipboardCheck } from "lucide-react";
import { Badge, Card, EmptyState } from "@/components/ui/primitives";
import { DataTable, inputClass } from "@/components/ui/data-table";
import { ErrorCard, LoadingCard } from "@/components/ui/states";
import { qaAnalysisApi } from "@/lib/api/qa-analysis";
import { useResource } from "@/lib/api/use-resource";
import { dateTime } from "@/lib/order-labels";
import { taskType } from "@/lib/worker-labels";

export function QaTaskList() {
  const { data, error, loading, reload } = useResource(qaAnalysisApi.tasks);
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("submitted_qa");
  if (loading && !data) return <LoadingCard rows={5} />;
  if (error || !data) return <ErrorCard error={error} onRetry={reload} />;
  const tasks = data.filter((task) => (!status || task.status === status)
    && `${task.name} ${task.reference} ${task.worker ?? ""}`.toLowerCase().includes(query.trim().toLowerCase()));
  return <div className="space-y-4">
    <div className="flex flex-wrap items-end gap-3 text-sm text-navy">
      <label className="min-w-48 flex-1">Search tasks<input type="search" className={inputClass} value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Task or worker" /></label>
      <label>Status<select className={inputClass} value={status} onChange={(event) => setStatus(event.target.value)}>
        <option value="submitted_qa">Awaiting review</option><option value="returned">Needs changes</option><option value="completed">Reviewed</option><option value="">All</option>
      </select></label>
      <button type="button" onClick={reload} className="rounded-btn border border-line bg-surface px-3 py-2">Refresh</button>
    </div>
    <Card>{!tasks.length ? <EmptyState icon={ClipboardCheck} title="No tasks to review" description="" /> :
      <DataTable headers={["Task", "Worker", "Submitted", "Quality", "Format check", "Status", ""]} minWidth={900}>
        {tasks.map((task) => <tr key={task.id}>
          <td><span className="block font-semibold">{task.name}</span><span className="text-xs text-muted">{task.reference} · {taskType(task.role)}</span></td>
          <td>{task.worker || "Unassigned"}</td>
          <td className="text-xs text-muted">{task.submitted_at ? dateTime(task.submitted_at) : "—"}</td>
          <td><span className="font-semibold">{task.document_work ? "Document" : task.quality?.score != null ? `${task.quality.score.toFixed(1)} / 100` : "Not scored"}</span>
            {task.quality && !task.quality.current && <span className="block text-xs text-warning-ink">Previous version</span>}
            {!!task.flags && <span className="block text-xs text-warning-ink">{task.flags} flags</span>}
          </td>
          <td>{task.document_work ? "—" : !task.format_check ? <span className="text-xs text-muted">Not checked</span>
            : !task.format_check.current ? <Badge tone="warning">Previous version</Badge>
            : <Badge tone={task.format_check.ok ? "success" : "warning"}>{task.format_check.ok ? "Passed" : "Needs changes"}</Badge>}</td>
          <td><Badge tone={task.status === "completed" ? "success" : task.status === "returned" ? "warning" : "info"}>
            {task.status === "completed" ? "Reviewed" : task.status === "returned" ? "Needs changes" : task.can_finalize ? "Final approval" : "Awaiting proofreading"}
          </Badge></td>
          <td><Link href={`/admin/qa/${task.id}`} className="inline-flex rounded-btn border border-line px-3 py-1.5 text-xs font-semibold text-navy hover:bg-cream">Review</Link></td>
        </tr>)}
      </DataTable>}</Card>
  </div>;
}
