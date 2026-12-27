"use client";

import { Wallet as WalletIcon } from "lucide-react";
import { Badge, Card, CardTitle, EmptyState } from "@/components/ui/primitives";
import { formatCurrency } from "@/lib/utils";
import { workerApi } from "@/lib/api/worker";
import { useResource } from "@/lib/api/use-resource";
import { ErrorCard, LoadingCard } from "@/components/ui/states";

const txTone: Record<string, "success" | "warning" | "error" | "neutral" | "info"> = {
  payroll_credit: "success",
  adjustment: "info",
  payout: "warning",
};

export function WalletView() {
  const { data, error, loading, reload } = useResource(() => workerApi.wallet());
  if (loading && !data) return <LoadingCard rows={5} />;
  if (error || !data) return <ErrorCard error={error} onRetry={reload} />;

  const txs = data.transactions ?? [];

  return (
    <div className="space-y-6">
      <Card className="bg-gradient-to-br from-navy to-navy-2 text-on-navy">
        <p className="text-xs font-bold uppercase tracking-[0.15em] text-on-navy-muted">Wallet balance</p>
        <p className="mt-2 font-display text-4xl font-bold">
          {formatCurrency(data.balance)}{" "}
          <span className="text-lg font-semibold text-amber">{data.currency}</span>
        </p>
        <p className="mt-2 text-sm text-on-navy-muted">
          Credits arrive when payroll records are pushed. Payouts debit this balance when paid out.
        </p>
      </Card>

      <Card>
        <CardTitle>Transactions</CardTitle>
        {txs.length === 0 ? (
          <EmptyState
            icon={WalletIcon}
            title="No wallet activity yet"
            description="When payable earnings are pushed to your wallet, credits appear here."
          />
        ) : (
          <div className="-mx-5 overflow-x-auto">
            <table className="w-full min-w-[640px] text-left text-sm">
              <thead className="bg-skeleton text-navy">
                <tr>
                  {["When", "Type", "Order", "Amount", "Note"].map((h) => (
                    <th key={h} className="px-5 py-3 font-semibold">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {txs.map((t) => (
                  <tr key={t.id} className="border-t border-line-neutral text-navy">
                    <td className="px-5 py-3 whitespace-nowrap">
                      {t.created_at ? new Date(t.created_at).toLocaleString() : "—"}
                    </td>
                    <td className="px-5 py-3">
                      <Badge tone={txTone[t.tx_type] ?? "neutral"}>{t.tx_type}</Badge>
                    </td>
                    <td className="px-5 py-3 font-mono text-[13px]">{t.order_reference ?? "—"}</td>
                    <td className="px-5 py-3 font-semibold">
                      {t.amount >= 0 ? "+" : ""}
                      {formatCurrency(t.amount)} {t.currency}
                    </td>
                    <td className="px-5 py-3 text-muted">{t.note ?? "—"}</td>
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
