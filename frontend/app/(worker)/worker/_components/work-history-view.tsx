"use client";

import { History } from "lucide-react";
import { Badge, Card, CardTitle, EmptyState } from "@/components/ui/primitives";
import { workerApi } from "@/lib/api/worker";
import { useResource } from "@/lib/api/use-resource";
import { ErrorCard, LoadingCard } from "@/components/ui/states";
import { dateFmt, statusMeta } from "@/lib/worker-labels";
import type { AssignmentStatus } from "@/lib/api/worker-types";

export function WorkHistoryView() {
  const { data, error, loading, reload } = useResource(() => workerApi.workHistory());
  if (loading && !data) return <LoadingCard rows={5} />;
  if (error || !data) return <ErrorCard error={error} onRetry={reload} />;

  return (
    <Card>
      <CardTitle>Transcription work history</CardTitle>
      {data.length === 0 ? (
        <EmptyState
          icon={History}
          title="No completed work yet"
          description="Accepted and submitted transcription assignments appear here as your work history."
        />
      ) : (
        <div className="-mx-5 overflow-x-auto">
          <table className="w-full min-w-[720px] text-left text-sm">
            <thead className="bg-skeleton text-navy">
              <tr>
                {["Order", "Matter", "Role", "Format", "Status", "Submitted"].map((h) => (
                  <th key={h} className="px-5 py-3 font-semibold">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {data.map((r) => {
                const st = (r.status || "offered") as AssignmentStatus;
                const meta = statusMeta[st] ?? { label: r.status ?? "—", tone: "neutral" as const };
                return (
                  <tr key={r.id} className="border-t border-line-neutral text-navy">
                    <td className="px-5 py-3 font-mono text-[13px]">{r.order_reference ?? "—"}</td>
                    <td className="px-5 py-3">{r.matter_name ?? "—"}</td>
                    <td className="px-5 py-3 capitalize">{r.role ?? "—"}</td>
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
    </Card>
  );
}
