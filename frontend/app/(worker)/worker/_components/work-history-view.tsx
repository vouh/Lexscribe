"use client";

import { History } from "lucide-react";
import { Badge, Card, EmptyState } from "@/components/ui/primitives";
import { workerApi } from "@/lib/api/worker";
import { useResource } from "@/lib/api/use-resource";
import { ErrorCard, LoadingCard } from "@/components/ui/states";
import { dateFmt, statusMeta, SUBMITTED_RECENT_DAYS, taskType } from "@/lib/worker-labels";
import type { AssignmentStatus } from "@/lib/api/worker-types";

export function WorkHistoryView() {
  const { data, error, loading, reload } = useResource(() => workerApi.workHistory());
  if (loading && !data) return <LoadingCard rows={5} />;
  if (error || !data) return <ErrorCard error={error} onRetry={reload} />;

  const cutoffMs = Date.now() - SUBMITTED_RECENT_DAYS * 24 * 60 * 60 * 1000;
  // History holds completed work plus submissions older than the Submitted recent window.
  const rows = data.filter((r) => {
    if (r.status === "completed") return true;
    if (!r.submitted_at) return r.status === "returned" || r.status === "submitted_qa";
    return new Date(r.submitted_at).getTime() < cutoffMs;
  });

  return (
    <div className="w-full space-y-5">
      {rows.length === 0 ? (
        <Card>
          <EmptyState
            icon={History}
            title="No archived work yet"
            description={`Completed jobs and submissions older than ${SUBMITTED_RECENT_DAYS} days appear here.`}
          />
        </Card>
      ) : (
        <div className="w-full overflow-x-auto rounded-card border border-line bg-surface">
          <table className="w-full min-w-[720px] text-left text-sm">
            <thead className="bg-skeleton text-navy">
              <tr>
                {["Task", "Matter", "Task type", "Format", "Status", "Submitted"].map((h) => (
                  <th key={h} className="px-5 py-3 font-semibold">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => {
                const st = (r.status || "offered") as AssignmentStatus;
                const meta = statusMeta[st] ?? { label: r.status ?? "—", tone: "neutral" as const };
                return (
                  <tr key={r.id} className="border-t border-line-neutral text-navy">
                    <td className="px-5 py-3 font-mono text-[13px]">{r.order_reference ?? "—"}</td>
                    <td className="px-5 py-3">{r.matter_name ?? "—"}</td>
                    <td className="px-5 py-3 capitalize">{taskType(r.role)}</td>
                    <td className="px-5 py-3">{r.transcript_type ?? "—"}</td>
                    <td className="px-5 py-3">
                      <Badge tone={meta.tone}>{meta.label}</Badge>
                    </td>
                    <td className="px-5 py-3 whitespace-nowrap">
                      {r.submitted_at ? dateFmt.format(new Date(r.submitted_at)) : "—"}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
