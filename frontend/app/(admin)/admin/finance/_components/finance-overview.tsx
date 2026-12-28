"use client";

import Link from "next/link";
import { useMemo, useState, type ReactNode } from "react";
import { ALL_TIME, periodQuery, PeriodFilter } from "@/app/(admin)/admin/_components/period-filter";
import { DataTable } from "@/components/ui/data-table";
import { Badge, Card, CardTitle } from "@/components/ui/primitives";
import { ErrorCard, LoadingCard } from "@/components/ui/states";
import { operationsApi, type FinanceSummary } from "@/lib/api/operations";
import { useResource } from "@/lib/api/use-resource";
import { dateTime, money } from "@/lib/order-labels";
import { FinanceCharts } from "./finance-charts";

const sums = (amounts: { currency: string; amount: string }[]) => amounts.map((a) => money(a.amount, a.currency)).join(" + ") || money(0);

export function FinanceOverview() {
  const [period, setPeriod] = useState(ALL_TIME);
  const query = periodQuery(period);
  const { data, error, loading, reload } = useResource(() => operationsApi.finance(query), [query]);
  // The charts redraw only when the figures change.
  const charts = useMemo(() => data && <FinanceCharts data={data} />, [data]);
  const filter = <PeriodFilter value={period} onChange={setPeriod} />;
  if (loading && !data) return <LoadingCard rows={6} />;
  if (error || !data) return <div className="space-y-5">{filter}<ErrorCard error={error} onRetry={reload} /></div>;
  const { clients, workers } = data;
  const cards: [string, string, string][] = [
    ["Collected", money(clients.collected), Number(clients.refunded) > 0 ? `${money(clients.refunded)} refunded since` : "Client payments received"],
    ["Awaiting collection", money(clients.awaiting), `${money(clients.due_now)} can be paid now`],
    ["Total billed", money(clients.billed), "Orders placed in this period"],
    ["Paid to workers", sums(workers.paid), "Payouts recorded"],
    ["Owed to workers", sums(workers.owed), `As of today. ${sums(workers.in_progress)} more not approved yet`],
    ["Left after payouts", money(data.net), "Collected less refunds and worker payouts"],
  ];
  return (
    <div className="space-y-5" aria-busy={loading}>
      {filter}
      {Number(clients.test_payments) > 0 && <p role="note" className="rounded-btn border border-amber bg-amber/10 px-4 py-3 text-sm text-navy">Includes {money(clients.test_payments)} of test payments. No real money was taken for those.</p>}
      <dl className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {cards.map(([label, value, note]) => (
          <div key={label} className="dashboard-stat-card dashboard-stat-card-admin rounded-btn border px-4 py-3">
            <dt className="text-xs text-muted">{label}</dt>
            <dd><span className="block text-xl font-semibold tabular-nums text-navy">{value}</span><span className="text-xs text-muted">{note}</span></dd>
          </div>
        ))}
      </dl>
      {charts}
      <Lists data={data} />
    </div>
  );
}

function List({ title, empty, shown, total, children }: { title: string; empty: string; shown: number; total: number; children: ReactNode }) {
  return (
    <Card className="min-w-0">
      <CardTitle>{title}</CardTitle>
      {shown ? children : <p className="py-4 text-sm text-muted">{empty}</p>}
      {total > shown && <p className="mt-3 text-xs text-muted">Showing the latest {shown} of {total}. Choose a shorter period to see the rest.</p>}
    </Card>
  );
}

function Lists({ data }: { data: FinanceSummary }) {
  const order = (row: { order_id: string; reference: string }) => <Link href={`/admin/orders/${row.order_id}`} className="font-semibold text-violet">{row.reference}</Link>;
  const { awaiting, payments, payouts } = data;
  return (
    <>
      <List title="Awaiting collection" empty="Clients owe nothing on orders from this period." shown={awaiting.length} total={awaiting.length}>
        <DataTable headers={["Order", "Client", "Price", "Paid", "Can be paid now", "Due when ready"]} minWidth={760}>
          {awaiting.map((row) => (
            <tr key={row.order_id}>
              <td>{order(row)}</td><td>{row.client}</td>
              {[row.price, row.paid, row.due_now, row.due_later].map((amount, i) => <td key={i} className="tabular-nums">{money(amount, row.currency)}</td>)}
            </tr>
          ))}
        </DataTable>
      </List>
      <List title="Payments from clients" empty="No client payments in this period." shown={payments.length} total={data.payments_total}>
        <DataTable headers={["Date", "Order", "Client", "Payment", "Amount"]} minWidth={700}>
          {payments.map((row) => (
            <tr key={row.id}>
              <td className="whitespace-nowrap">{dateTime(row.at)}</td><td>{order(row)}</td><td>{row.client}</td>
              <td><span className="flex items-center gap-2">{row.part}{row.test && <Badge tone="warning">Test</Badge>}</span></td>
              <td className="font-semibold tabular-nums">{money(row.amount, row.currency)}</td>
            </tr>
          ))}
        </DataTable>
      </List>
      <List title="Payments to workers" empty="No worker payouts in this period. Record them in the Payouts tab." shown={payouts.length} total={data.payouts_total}>
        <DataTable headers={["Date", "Worker", "Reference", "Amount"]}>
          {payouts.map((row) => (
            <tr key={row.id}>
              <td className="whitespace-nowrap">{dateTime(row.at)}</td><td>{row.worker}</td><td className="break-words">{row.note || "—"}</td>
              <td className="font-semibold tabular-nums">{money(row.amount, row.currency)}</td>
            </tr>
          ))}
        </DataTable>
      </List>
    </>
  );
}
