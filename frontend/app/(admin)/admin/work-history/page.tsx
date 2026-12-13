"use client";

import { PageHeader, Card, CardTitle, EmptyState, Badge } from "@/components/ui/primitives";
import { adminApi } from "@/lib/api/admin";
import { useResource } from "@/lib/api/use-resource";
import { ErrorCard, LoadingCard } from "@/components/ui/states";
import { History } from "lucide-react";

export default function AdminWorkHistoryPage() {
  const { data, error, loading, reload } = useResource(() => adminApi.workHistory());

  return (
    <>
      <PageHeader
        eyebrow="Admin Dashboard"
        title="Work History"
        description="Transcription assignment history across workers (adapted from session-history — no RDP)."
      />
      <Card>
        <CardTitle>Assignments</CardTitle>
        {loading && !data ? (
          <LoadingCard rows={4} />
        ) : error || !data ? (
          <ErrorCard error={error} onRetry={reload} />
        ) : data.length === 0 ? (
          <EmptyState icon={History} title="No history yet" description="Completed and in-flight assignments appear here." />
        ) : (
          <div className="-mx-5 overflow-x-auto">
            <table className="w-full min-w-[720px] text-left text-sm">
              <thead className="bg-skeleton text-navy">
                <tr>
                  {["Order", "Matter", "Role", "Status", "Submitted"].map((h) => (
                    <th key={h} className="px-5 py-3 font-semibold">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {data.map((r) => (
                  <tr key={r.id} className="border-t border-line-neutral text-navy">
                    <td className="px-5 py-3 font-mono text-[13px]">{r.order_reference ?? "—"}</td>
                    <td className="px-5 py-3">{r.matter_name ?? "—"}</td>
                    <td className="px-5 py-3 capitalize">{r.role ?? "—"}</td>
                    <td className="px-5 py-3">
                      <Badge tone="neutral">{r.status ?? "—"}</Badge>
                    </td>
                    <td className="px-5 py-3">
                      {r.submitted_at ? new Date(r.submitted_at).toLocaleString() : "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </>
  );
}
