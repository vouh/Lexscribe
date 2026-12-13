"use client";

import { MessageSquareText, ShieldCheck } from "lucide-react";
import { Badge, Card, CardTitle, EmptyState, IconTile } from "@/components/ui/primitives";
import { workerApi } from "@/lib/api/worker";
import { dateFmt, errorCategoryLabel, outcomeMeta } from "@/lib/worker-labels";
import { ErrorCard, LoadingCard } from "@/components/ui/states";
import { useResource } from "@/lib/api/use-resource";

const tierNote: Record<string, string> = {
  S: "Eligible for complex work",
  A: "Standard preferred allocation",
  B: "Routine work with extra reviewer oversight",
  C: "Supervised allocation or retraining",
  provisional: "Fewer than 3 scored jobs",
};

const score = (v: number | null) => (v === null ? "—" : String(v));

export function QaFeedbackView() {
  const { data, error, loading, reload } = useResource(() => workerApi.qaFeedback());
  if (loading && !data) return <LoadingCard rows={5} />;
  if (error || !data) return <ErrorCard error={error} onRetry={reload} />;

  const { quality, reviews } = data;
  return (
    <div className="space-y-6">
      <Card className="flex flex-wrap items-center gap-5">
        <IconTile icon={ShieldCheck} />
        <div>
          <p className="text-sm font-semibold text-navy">Quality Index</p>
          <p className="font-display text-3xl font-bold text-navy">{quality.index ?? "Not scored"}</p>
        </div>
        <div className="ml-auto text-right text-sm">
          <p className="font-semibold text-navy">Tier {quality.tier}</p>
          <p className="text-muted">{tierNote[quality.tier]}</p>
          <p className="text-xs text-muted">Mean of your last {quality.scored_jobs} scored job(s), max 10</p>
        </div>
      </Card>

      <Card>
        <CardTitle>Reviews</CardTitle>
        {reviews.length === 0 ? (
          <EmptyState
            icon={MessageSquareText}
            title="No QA reviews yet"
            description="When a proofreader reviews one of your transcripts, the score and error categories appear here."
          />
        ) : (
          <div className="-mx-5 overflow-x-auto">
            <table className="w-full min-w-[820px] text-left text-sm">
              <thead className="bg-skeleton text-navy">
                <tr>
                  {["Order", "Date", "Accuracy 40%", "Format 25%", "Verification 20%", "First pass 15%", "Score", "Outcome"].map(
                    (h) => (
                      <th key={h} scope="col" className="px-5 py-3 font-semibold">
                        {h}
                      </th>
                    ),
                  )}
                </tr>
              </thead>
              <tbody>
                {reviews.map((r) => (
                  <tr key={r.id} className="border-t border-line-neutral align-top text-navy">
                    <td className="px-5 py-3 font-mono text-[13px]">{r.order_reference}</td>
                    <td className="px-5 py-3 whitespace-nowrap">{dateFmt.format(new Date(r.created_at))}</td>
                    <td className="px-5 py-3">{score(r.accuracy)}</td>
                    <td className="px-5 py-3">{score(r.formatting)}</td>
                    <td className="px-5 py-3">{score(r.verification)}</td>
                    <td className="px-5 py-3">{score(r.first_pass)}</td>
                    <td className="px-5 py-3 font-semibold">{r.score ?? "Not scored"}</td>
                    <td className="px-5 py-3">
                      <Badge tone={outcomeMeta[r.outcome].tone}>{outcomeMeta[r.outcome].label}</Badge>
                      {r.critical_errors > 0 && (
                        <p className="mt-1 text-xs font-semibold text-error">{r.critical_errors} critical</p>
                      )}
                      {Object.keys(r.error_categories).length > 0 && (
                        <p className="mt-1 text-xs text-muted">
                          {Object.entries(r.error_categories)
                            .map(([k, n]) => `${errorCategoryLabel[k] ?? k} ×${n}`)
                            .join(", ")}
                        </p>
                      )}
                      {r.notes && <p className="mt-1 max-w-xs text-xs text-navy-soft">{r.notes}</p>}
                    </td>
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
