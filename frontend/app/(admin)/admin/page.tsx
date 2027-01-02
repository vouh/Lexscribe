"use client";

import {DashboardFeed} from "@/components/operations/dashboard-feed";
import { useState } from "react";
import Link from "next/link";
import { Badge, Card } from "@/components/ui/primitives";
import { OrdersByStage } from "@/app/(admin)/admin/_components/orders-by-stage";
import { ALL_TIME, periodQuery, PeriodFilter } from "@/app/(admin)/admin/_components/period-filter";
import { ErrorCard, LoadingCard } from "@/components/ui/states";
import { TrendChart } from "@/components/ui/trend-chart";
import { DataTable } from "@/components/ui/data-table";
import { operationsApi } from "@/lib/api/operations";
import { useResource } from "@/lib/api/use-resource";
import { useCan } from "@/lib/auth/access";
import { dateOnly, dateTime, money, stageInfo } from "@/lib/order-labels";
import { taskType } from "@/lib/worker-labels";

/** Names a day or month from the server's date, without moving it to another time zone. */
const dateName = (date: string, options: Intl.DateTimeFormatOptions) => new Date(date).toLocaleDateString("en-US", { ...options, timeZone: "UTC" });
/** Short amount for the scale; the exact amount shows on hover. */
const axisMoney = (amount: number) => new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", notation: "compact", maximumFractionDigits: 1 }).format(amount);
const title = "mb-4 text-sm font-semibold text-navy";
const LATEST_ORDERS = 3;

/** The newest orders, whatever period the graphs show. */
function LatestOrders() {
  const { data, error, loading, reload } = useResource(operationsApi.orders);
  if (loading && !data) return <LoadingCard rows={LATEST_ORDERS} />;
  if (error || !data) return <ErrorCard error={error} onRetry={reload} />;
  const orders = [...data].sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at)).slice(0, LATEST_ORDERS);
  return (
    <Card className="min-w-0">
      <div className="mb-4 flex items-center justify-between gap-3">
        <h2 className="text-sm font-semibold text-navy">Latest orders</h2>
        <Link href="/admin/orders" className="text-sm font-semibold text-violet hover:underline">View all orders</Link>
      </div>
      {orders.length === 0 ? <p className="text-sm text-muted">No orders yet.</p> : (
        <DataTable headers={["Order", "Client", "Stage", "Date", ""]}>
          {orders.map((o) => {
            const stage = stageInfo(o.stage);
            return (
              <tr key={o.id}>
                <td className="max-w-sm"><Link href={`/admin/orders/${o.id}`} className="font-semibold break-words text-violet hover:underline">{o.matter_name || "Order"}</Link></td>
                <td>{String(o.intake?.client_name ?? "—")}</td>
                <td><Badge tone={stage.tone}>{stage.label}</Badge></td>
                <td className="whitespace-nowrap">{dateOnly(o.created_at)}</td>
                <td><span className="flex justify-end"><Link href={`/admin/orders/${o.id}`} aria-label={`Open ${o.matter_name || "Order"}`} className="inline-flex rounded-btn border border-line px-4 py-2 text-xs font-semibold text-navy hover:bg-cream">Open</Link></span></td>
              </tr>
            );
          })}
        </DataTable>
      )}
    </Card>
  );
}

export default function AdminOverviewPage() {
  const [period, setPeriod] = useState(ALL_TIME);
  const can = useCan();
  const query = periodQuery(period);
  const { data, error, loading, reload } = useResource(() => operationsApi.overview(query), [query]);
  const filter = <PeriodFilter value={period} onChange={setPeriod} />;
  if (loading && !data) return <LoadingCard rows={6} />;
  if (error || !data) return <div className="space-y-5">{filter}<ErrorCard error={error} onRetry={reload} /></div>;
  const { kpis, timeline, unit, orders_by_status: statuses } = data;
  const long = timeline.length > 12;
  const time = {
    labels: timeline.map((t) => dateName(t.date, unit === "day" ? { month: "short", day: "numeric", year: "numeric" } : { month: "long", year: "numeric" })),
    axisLabels: timeline.map((t) => dateName(t.date, unit === "day" ? { month: "short", day: "numeric" } : long ? { month: "short", year: "2-digit" } : { month: "short" })),
  };
  // New orders have their own rows below, so their count is left out here.
  const waiting = data.needs_attention.filter((item) => item.count > 0 && item.label !== "Orders awaiting intake review");

  return (
    <div className="space-y-5" aria-busy={loading}>
      {filter}
      <dl className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        {[
          ["Total orders", kpis.orders],
          ["Open orders", data.kpis.orders - statuses.delivered - statuses.settlement_eligible],
          ["Tasks in progress", kpis.transcriptions_active],
          ["Tasks completed", kpis.transcriptions_completed],
          ...(can("finance.view") ? [["Paid so far", money(kpis.received)], ["Still to be paid", money(kpis.still_to_pay)]] : []),
        ].map(([label, value]) => (
          <div key={label} className="dashboard-stat-card rounded-btn border px-4 py-2.5">
            <dt className="truncate text-xs text-muted" title={String(label)}>{label}</dt>
            <dd className="text-lg font-semibold tabular-nums text-navy">{value}</dd>
          </div>
        ))}
      </dl>

      <div className="grid gap-4 lg:grid-cols-3">
        {can("finance.view") && <Card className="min-w-0 lg:col-span-2">
          <h2 className={title}>Payments so far</h2>
          <TrendChart
            label="Client payments"
            {...time}
            series={[
              { label: "Total received", tone: "text-violet", values: timeline.map((t) => Number(t.received_total)) },
              { label: `Received that ${unit}`, tone: "text-green", values: timeline.map((t) => Number(t.received)) },
            ]}
            format={(value) => money(value)}
            axis={axisMoney}
          />
        </Card>}
        <OrdersByStage statuses={statuses} />
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="min-w-0">
          <h2 className={title}>Transcriptions</h2>
          <TrendChart
            label="Transcriptions"
            {...time}
            series={[
              { label: "Started", tone: "text-violet", values: timeline.map((t) => t.started) },
              { label: "Completed", tone: "text-green", values: timeline.map((t) => t.completed) },
            ]}
          />
        </Card>
        <Card className="min-w-0">
          <h2 className={title}>New orders</h2>
          <TrendChart label="New orders" {...time} series={[{ label: "Orders", tone: "text-violet", values: timeline.map((t) => t.orders) }]} height={245} />
        </Card>
      </div>

      <DashboardFeed area="admin"/>
      {can("orders.view") && <LatestOrders />}

      {waiting.length > 0 && (
        <ul aria-label="Needs attention" className="flex flex-wrap gap-2">
          {waiting.map((item) => (
            <li key={item.label}><Link href={item.href} className="inline-flex items-center gap-2 rounded-pill border border-line bg-surface px-4 py-2 text-sm text-navy hover:bg-cream">{item.label}<strong className="text-terracotta">{item.count}</strong></Link></li>
          ))}
        </ul>
      )}

      {data.deadlines.length > 0 && (
        <Card className="min-w-0">
          <h2 className={title}>Due in the next 48 hours</h2>
          <DataTable headers={["Order", "Task", "Expert", "Due", "State"]}>
            {data.deadlines.map((d) => (
              <tr key={`${d.order_id}-${d.role}-${d.due_at}`}>
                <td>{can("orders.view") ? <Link href={`/admin/orders/${d.order_id}`} className="font-semibold text-violet">View order</Link> : "—"}</td>
                <td>{taskType(d.role)}</td>
                <td>{d.worker ?? "Unassigned"}</td>
                <td>{dateTime(d.due_at)}</td>
                <td><Badge tone={d.overdue ? "error" : "warning"}>{d.overdue ? "Overdue" : "Due soon"}</Badge></td>
              </tr>
            ))}
          </DataTable>
        </Card>
      )}
    </div>
  );
}
