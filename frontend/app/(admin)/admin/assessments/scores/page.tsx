"use client";

import { PageHeader, Card, CardTitle, Badge, EmptyState } from "@/components/ui/primitives";
import { adminApi } from "@/lib/api/admin";
import { useResource } from "@/lib/api/use-resource";
import { ErrorCard, LoadingCard } from "@/components/ui/states";
import { BarChart3 } from "lucide-react";

export default function AssessmentScoresPage() {
  const { data, error, loading, reload } = useResource(() => adminApi.scores());

  return (
    <>
      <PageHeader
        eyebrow="Admin Dashboard"
        title="Assessment Scores"
        description="Grade ledger for worker MCQ attempts. Override scores when remediation requires it."
      />
      <Card>
        <CardTitle>Ledger</CardTitle>
        {loading && !data ? (
          <LoadingCard rows={4} />
        ) : error || !data ? (
          <ErrorCard error={error} onRetry={reload} />
        ) : data.length === 0 ? (
          <EmptyState
            icon={BarChart3}
            title="No scores yet"
            description="Results appear when workers submit assessments."
          />
        ) : (
          <div className="-mx-5 overflow-x-auto">
            <table className="w-full min-w-[720px] text-left text-sm">
              <thead className="bg-skeleton text-navy">
                <tr>
                  {["Worker", "Assessment", "Score", "Passed", "Completed"].map((h) => (
                    <th key={h} className="px-5 py-3 font-semibold">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {data.map((r) => (
                  <tr key={r.result_id} className="border-t border-line-neutral text-navy">
                    <td className="px-5 py-3 font-semibold">{r.worker_display_name}</td>
                    <td className="px-5 py-3">{r.title}</td>
                    <td className="px-5 py-3">{r.score_pct ?? "—"}</td>
                    <td className="px-5 py-3">
                      {r.passed == null ? (
                        "—"
                      ) : (
                        <Badge tone={r.passed ? "success" : "error"}>{r.passed ? "Yes" : "No"}</Badge>
                      )}
                    </td>
                    <td className="px-5 py-3 whitespace-nowrap">
                      {r.completed_at ? new Date(r.completed_at).toLocaleString() : "—"}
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
