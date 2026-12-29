"use client";

import { Card, EmptyState } from "@/components/ui/primitives";
import { adminApi } from "@/lib/api/admin";
import { useResource } from "@/lib/api/use-resource";
import { ErrorCard, LoadingCard } from "@/components/ui/states";
import { Trophy } from "lucide-react";

export function LeaderboardView() {
  const { data, error, loading, reload } = useResource(() => adminApi.leaderboard(), [], 10_000);

  return (
    <>
      <Card>
        {loading && !data ? (
          <LoadingCard rows={4} />
        ) : error || !data ? (
          <ErrorCard error={error} onRetry={reload} />
        ) : data.length === 0 ? (
          <EmptyState icon={Trophy} title="No scores yet" description="" />
        ) : (
          <div className="-mx-5 overflow-x-auto">
            <table className="w-full min-w-[640px] text-left text-sm">
              <thead className="bg-skeleton text-navy">
                <tr>
                  {["Rank", "Expert", "Assessment", "Admin reviews", "QA", "Overall"].map((h) => (
                    <th key={h} className="px-5 py-3 font-semibold">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {data.map((r) => (
                  <tr key={r.worker_id} className="border-t border-line-neutral text-navy">
                    <td className="px-5 py-3 font-mono">#{r.rank}</td>
                    <td className="px-5 py-3 font-semibold">{r.display_name}</td>
                    <td className="px-5 py-3">{r.assessment_score ?? "—"}</td>
                    <td className="px-5 py-3">{r.review_stars == null ? "—" : `${r.review_stars.toFixed(1)} / 5`}</td>
                    <td className="px-5 py-3">{r.qa_index ?? "—"}</td>
                    <td className="px-5 py-3 font-semibold">{r.composite}</td>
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
