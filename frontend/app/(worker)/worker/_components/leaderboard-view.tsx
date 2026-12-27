"use client";

import { Trophy } from "lucide-react";
import { Badge, Card, CardTitle, EmptyState } from "@/components/ui/primitives";
import { workerApi } from "@/lib/api/worker";
import { useResource } from "@/lib/api/use-resource";
import { ErrorCard, LoadingCard } from "@/components/ui/states";

export function LeaderboardView() {
  const board = useResource(() => workerApi.leaderboard());
  const me = useResource(() => workerApi.leaderboardMe());

  if (board.loading && !board.data) return <LoadingCard rows={5} />;
  if (board.error || !board.data) return <ErrorCard error={board.error} onRetry={board.reload} />;

  return (
    <div className="space-y-6">
      {me.data && (
        <Card className="flex flex-wrap items-center gap-4 bg-cream/50">
          <Trophy className="size-8 text-amber" />
          <div>
            <p className="text-sm font-semibold text-navy">Your rank</p>
            <p className="font-display text-2xl font-bold text-navy">#{me.data.rank}</p>
          </div>
          <div className="ml-auto grid grid-cols-3 gap-4 text-center text-sm">
            <div>
              <p className="text-xs text-muted">Composite</p>
              <p className="font-semibold text-navy">{me.data.composite}</p>
            </div>
            <div>
              <p className="text-xs text-muted">Assessment 40%</p>
              <p className="font-semibold text-navy">{me.data.assessment_score ?? "—"}</p>
            </div>
            <div>
              <p className="text-xs text-muted">QA index 60%</p>
              <p className="font-semibold text-navy">{me.data.qa_index ?? "—"}</p>
            </div>
          </div>
        </Card>
      )}

      <Card>
        <CardTitle>Leaderboard</CardTitle>
        {board.data.length === 0 ? (
          <EmptyState
            icon={Trophy}
            title="No ranked workers yet"
            description="Ranks appear after assessment scores or QA reviews are recorded."
          />
        ) : (
          <div className="-mx-5 overflow-x-auto">
            <table className="w-full min-w-[640px] text-left text-sm">
              <thead className="bg-skeleton text-navy">
                <tr>
                  {["Rank", "Worker", "Assessment", "QA index", "Composite"].map((h) => (
                    <th key={h} className="px-5 py-3 font-semibold">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {board.data.map((r) => (
                  <tr key={`${r.rank}-${r.display_name}`} className="border-t border-line-neutral text-navy">
                    <td className="px-5 py-3 font-mono">#{r.rank}</td>
                    <td className="px-5 py-3 font-semibold">
                      {r.display_name}
                      {!r.anonymized && <Badge tone="info">You</Badge>}
                    </td>
                    <td className="px-5 py-3">{r.assessment_score ?? "—"}</td>
                    <td className="px-5 py-3">{r.qa_index ?? "—"}</td>
                    <td className="px-5 py-3 font-semibold">{r.composite}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}
