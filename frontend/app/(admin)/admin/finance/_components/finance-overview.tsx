"use client";

import Link from "next/link";
import { useMemo, type ReactNode } from "react";
import { useFinancePeriod } from "./finance-period";
import { DataTable } from "@/components/ui/data-table";
import { Badge, Card } from "@/components/ui/primitives";
import { ErrorCard, LoadingCard } from "@/components/ui/states";
import { operationsApi, type FinanceSummary } from "@/lib/api/operations";
import { useResource } from "@/lib/api/use-resource";
import { dateTime, money } from "@/lib/order-labels";
import { FinanceCharts } from "./finance-charts";

const sums = (amounts: { currency: string; amount: string }[]) => amounts.map((a) => money(a.amount, a.currency)).join(" + ") || money(0);

type Section = "awaiting" | "payments" | "payouts";
type PageProps = { navigation?: ReactNode };

export function AwaitingCollection(props: PageProps) {
  return <FinanceOverview {...props} section="awaiting" />;
}

export function ClientPayments(props: PageProps) {
  return <FinanceOverview {...props} section="payments" />;
}

export function WorkerPayments(props: PageProps) {
  return <FinanceOverview {...props} section="payouts" />;
}

export function FinanceOverview({ section, navigation }: PageProps & { section?: Section } = {}) {
  const { query } = useFinancePeriod();
  const { data, error, loading, reload } = useResource(() => operationsApi.finance(query), [query]);
  // The charts redraw only when the figures change.
  const charts = useMemo(() => data && <FinanceCharts data={data} />, [data]);
  if (loading && !data) return <LoadingCard rows={3} />;
  if (error || !data) return <ErrorCard error={error} onRetry={reload} />;
  if (section) return <div className="space-y-3" aria-busy={loading}>
    {navigation}
    {section === "payments" && <dl className="grid grid-cols-2 gap-2">
      {[
        ["Total paid", money(data.clients.collected)],
        ["Remaining to be paid", money(data.clients.awaiting)],
      ].map(([label, value]) => <div key={label} className="dashboard-stat-card dashboard-stat-card-admin flex min-w-0 items-center justify-between gap-3 rounded-xl border px-3 py-2.5">
        <dt className="text-xs text-muted">{label}</dt>
        <dd className="text-lg font-semibold tabular-nums text-navy">{value}</dd>
      </div>)}
    </dl>}
    <Card><Lists data={data} section={section} /></Card>
  </div>;
  const { clients, workers } = data;
  const cards: [string, string][] = [
    ["Collected", money(clients.collected)],
    ["Awaiting collection", money(clients.awaiting)],
    ["Total billed", money(clients.billed)],
    ["Paid to experts", sums(workers.paid)],
    ["Owed to experts", sums(workers.owed)],
    ["Net collected", money(data.net)],
  ];
  return (
    <div className="space-y-3" aria-busy={loading}>
      <dl className="grid grid-cols-2 gap-2 md:grid-cols-3 xl:grid-cols-6">
        {cards.map(([label, value]) => (
          <div key={label} className="dashboard-stat-card dashboard-stat-card-admin flex min-w-0 flex-col justify-center rounded-xl border px-3 py-2">
            <dt className="text-[11px] text-muted">{label}</dt>
            <dd className="mt-0.5 break-words text-base font-semibold tabular-nums text-navy">{value}</dd>
          </div>
        ))}
      </dl>
      {Number(clients.test_payments) > 0 && <div className="flex justify-end"><Badge tone="warning">Test payments · {money(clients.test_payments)}</Badge></div>}
      {charts}
    </div>
  );
}

function List({ empty, shown, total, children }: { empty: string; shown: number; total: number; children: ReactNode }) {
  return (
    <div className="min-w-0">
      {shown ? children : <p className="py-4 text-sm text-muted">{empty}</p>}
      {total > shown && <p className="mt-3 text-xs text-muted">Latest {shown} of {total}</p>}
    </div>
  );
}

function Lists({ data, section }: { data: FinanceSummary; section: Section }) {
  const order = (row: { order_id: string; reference: string }) => <Link href={`/admin/orders/${row.order_id}`} className="font-semibold text-violet">View order</Link>;
  const { awaiting, payments, payouts } = data;
  return (
    <>
      {section === "awaiting" && <List empty="Nothing awaiting collection." shown={awaiting.length} total={awaiting.length}>
        <DataTable headers={["Order", "Client", "Price", "Paid", "Can be paid now", "Due when ready"]} minWidth={760}>
          {awaiting.map((row) => (
            <tr key={row.order_id}>
              <td>{order(row)}</td><td>{row.client}</td>
              {[row.price, row.paid, row.due_now, row.due_later].map((amount, i) => <td key={i} className="tabular-nums">{money(amount, row.currency)}</td>)}
            </tr>
          ))}
        </DataTable>
      </List>}
      {section === "payments" && <List empty="No client payments." shown={payments.length} total={data.payments_total}>
        <DataTable headers={["Date", "Order", "Client", "Payment", "Amount"]} minWidth={700}>
          {payments.map((row) => (
            <tr key={row.id}>
              <td className="whitespace-nowrap">{dateTime(row.at)}</td><td>{order(row)}</td><td>{row.client}</td>
              <td><span className="flex items-center gap-2">{row.part}{row.test && <Badge tone="warning">Test</Badge>}</span></td>
              <td className="font-semibold tabular-nums">{money(row.amount, row.currency)}</td>
            </tr>
          ))}
        </DataTable>
      </List>}
      {section === "payouts" && <List empty="No expert payments." shown={payouts.length} total={data.payouts_total}>
        <DataTable headers={["Date", "Expert", "Reference", "Amount"]}>
          {payouts.map((row) => (
            <tr key={row.id}>
              <td className="whitespace-nowrap">{dateTime(row.at)}</td><td>{row.worker}</td><td className="break-words">{row.note || "—"}</td>
              <td className="font-semibold tabular-nums">{money(row.amount, row.currency)}</td>
            </tr>
          ))}
        </DataTable>
      </List>}
    </>
  );
}
