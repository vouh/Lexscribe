"use client";

import Link from "next/link";
import { useState } from "react";
import { CreditCard } from "lucide-react";
import { DataTable } from "@/components/ui/data-table";
import { Badge, Button, Card, EmptyState, type BadgeTone } from "@/components/ui/primitives";
import { ErrorCard, LoadingCard } from "@/components/ui/states";
import { operationsApi, type StripeLog } from "@/lib/api/operations";
import { useResource } from "@/lib/api/use-resource";
import { dateTime, money } from "@/lib/order-labels";

const PAGE = 50;
const OUTCOMES: Record<StripeLog["items"][number]["outcome"], { label: string; tone: BadgeTone }> = {
  paid: { label: "Paid", tone: "success" },
  failed: { label: "Refused", tone: "error" },
  refunded: { label: "Refunded", tone: "warning" },
  expired: { label: "Not completed", tone: "neutral" },
  problem: { label: "Needs checking", tone: "error" },
};
const PART: Record<string, string> = { deposit: "First half", balance: "Second half", full: "Full payment" };

/** Every payment, refusal, refund and abandoned payment page Stripe reported. */
export function StripeLogView() {
  const [outcome, setOutcome] = useState("");
  const [page, setPage] = useState(0);
  const query = new URLSearchParams({ limit: String(PAGE), offset: String(page * PAGE), ...(outcome && { outcome }) }).toString();
  const { data, error, loading, reload } = useResource(() => operationsApi.stripeLog(query), [query]);
  if (loading && !data) return <LoadingCard rows={6} />;
  if (error || !data) return <ErrorCard error={error} onRetry={reload} />;
  const setup = data.mode === "off" ? "Stripe is not connected on this server, so clients can't pay by card yet. Add the Stripe secret key and webhook secret to the server settings."
    : !data.webhook_configured ? "The Stripe webhook is not set up. Payments are still confirmed, but refused cards and refunds won't appear here."
    : data.mode === "test" ? "Stripe is in test mode. No real money is taken." : null;
  return (
    <div className="space-y-4" aria-busy={loading}>
      {setup && <p role="note" className="rounded-btn border border-amber bg-amber/10 px-4 py-3 text-sm text-navy">{setup}</p>}
      <select aria-label="Filter by result" value={outcome} onChange={(e) => { setOutcome(e.target.value); setPage(0); }}
        className="rounded-btn border border-line bg-surface px-3 py-2.5 text-sm text-navy">
        <option value="">All results</option>
        {Object.entries(OUTCOMES).map(([value, { label }]) => <option key={value} value={value}>{label}</option>)}
      </select>
      <Card className="min-w-0">
        {!data.items.length ? <EmptyState icon={CreditCard} title={outcome ? "Nothing with this result" : "Nothing from Stripe yet"} description="Payments, refused cards and refunds appear here as they happen." /> : (
          <DataTable headers={["Date", "Order", "Client", "Payment", "Amount", "Result", "Stripe reference"]} minWidth={960}>
            {data.items.map((row) => (
              <tr key={row.id}>
                <td className="whitespace-nowrap">{dateTime(row.at)}</td>
                <td><Link href={`/admin/orders/${row.order_id}`} className="font-semibold text-violet hover:underline">{row.reference}</Link></td>
                <td>{row.client}</td>
                <td>{(row.stage && PART[row.stage]) || "—"}</td>
                <td className="font-semibold tabular-nums">{money(row.amount, row.currency)}</td>
                <td><span className="flex items-center gap-2"><Badge tone={OUTCOMES[row.outcome].tone}>{OUTCOMES[row.outcome].label}</Badge>{row.test && <Badge tone="warning">Test</Badge>}</span>
                  {row.reason && <span className="mt-1 block max-w-xs text-xs break-words text-muted">{row.reason}</span>}</td>
                <td className="max-w-48 text-xs break-all text-muted">{row.payment_intent_id ?? "—"}</td>
              </tr>
            ))}
          </DataTable>
        )}
      </Card>
      {data.total > PAGE && <div className="flex justify-between">
        <Button variant="secondary" disabled={!page || loading} onClick={() => setPage((n) => n - 1)}>Previous</Button>
        <Button variant="secondary" disabled={(page + 1) * PAGE >= data.total || loading} onClick={() => setPage((n) => n + 1)}>Next</Button>
      </div>}
    </div>
  );
}
