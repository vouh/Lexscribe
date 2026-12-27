"use client";

import { Wallet } from "lucide-react";
import { Badge, Card, CardTitle, EmptyState } from "@/components/ui/primitives";
import { formatCurrency } from "@/lib/utils";
import { workerApi } from "@/lib/api/worker";
import { dateFmt, payrollMeta, taskType } from "@/lib/worker-labels";
import { ErrorCard, LoadingCard } from "@/components/ui/states";
import { useResource } from "@/lib/api/use-resource";

export function EarningsView() {
  const { data, error, loading, reload } = useResource(() => workerApi.earnings());
  if (loading && !data) return <LoadingCard rows={5} />;
  if (error || !data) return <ErrorCard error={error} onRetry={reload} />;

  const { summaries, records } = data;
  const tiles = summaries.flatMap(summary => [
    { label: "This month", value: summary.this_month, note: "Allocated this calendar month" },
    { label: "Payable", value: summary.payable, note: "Paid at the monthly payroll cut-off" },
    { label: "Held", value: summary.held, note: "5% retained for 7 days after delivery" },
    { label: "Paid", value: summary.paid, note: "Credited to wallet" },
  ].map(tile => ({...tile, currency: summary.currency})));

  return (
    <div className="space-y-6">
      <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-4">
        {tiles.map((t) => (
          <Card key={`${t.currency}-${t.label}`}>
            <p className="text-sm font-semibold text-navy">{t.label}</p>
            <p className="font-display text-2xl font-bold text-navy">{formatCurrency(t.value, t.currency)}</p>
            <p className="mt-1 text-xs text-muted">{t.note}</p>
          </Card>
        ))}
      </div>

      <Card>
        <CardTitle>Per-job ledger</CardTitle>
        {records.length === 0 ? (
          <EmptyState
            icon={Wallet}
            title="No earnings recorded yet"
            description="Earnings appear once a job you worked on passes QA. Amounts come from the backend payroll engine, never the browser."
          />
        ) : (
          <div className="-mx-5 overflow-x-auto">
            <table className="w-full min-w-[720px] text-left text-sm">
              <thead className="bg-skeleton text-navy">
                <tr>
                  {["Task type", "Recorded", "Amount", "Retained", "Release", "Status"].map((h) => (
                    <th key={h} scope="col" className="px-5 py-3 font-semibold">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {records.map((r) => (
                  <tr key={r.id} className="border-t border-line-neutral text-navy">
                    <td className="px-5 py-3 capitalize">{taskType(r.role)}</td>
                    <td className="px-5 py-3">{dateFmt.format(new Date(r.created_at))}</td>
                    <td className="px-5 py-3 font-semibold">{formatCurrency(r.calculated_amount, r.currency)}</td>
                    <td className="px-5 py-3">{formatCurrency(r.retained_amount, r.currency)}</td>
                    <td className="px-5 py-3">
                      {r.retention_release_at ? dateFmt.format(new Date(r.retention_release_at)) : "—"}
                    </td>
                    <td className="px-5 py-3">
                      <Badge tone={payrollMeta[r.status].tone}>{payrollMeta[r.status].label}</Badge>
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
