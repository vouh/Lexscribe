"use client";

import Link from "next/link";
import { CalendarClock } from "lucide-react";
import { Badge, Card, CardTitle, EmptyState } from "@/components/ui/primitives";
import { ErrorCard, LoadingCard } from "@/components/ui/states";
import { Bars } from "@/components/ui/bars";
import { DataTable } from "@/components/ui/data-table";
import { operationsApi } from "@/lib/api/operations";
import { useResource } from "@/lib/api/use-resource";
import { dateTime, money, ORDER_STATUS, words } from "@/lib/order-labels";
import { cn } from "@/lib/utils";
import { taskType } from "@/lib/worker-labels";

export default function AdminOverviewPage() {
  const { data, error, loading, reload } = useResource(operationsApi.overview);
  if (loading && !data) return <LoadingCard rows={6} />;
  if (error || !data) return <ErrorCard error={error} onRetry={reload} />;
  const open = Object.entries(data.orders_by_status)
    .filter(([status]) => (ORDER_STATUS[status]?.step ?? 0) < 3)
    .reduce((sum, [, count]) => sum + count, 0);
  const thisMonth = data.revenue.at(-1);

  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-3">
        {[
          ["Open orders", String(open)],
          ["Delivered orders", String(data.orders_by_status.delivered + data.orders_by_status.settlement_eligible)],
          ["Client payments this month", money(thisMonth?.amount ?? 0)],
        ].map(([label, value]) => (
          <Card key={label}>
            <p className="text-sm text-muted">{label}</p>
            <p className="mt-1 font-display text-3xl font-bold text-navy">{value}</p>
          </Card>
        ))}
      </div>

      <Card>
        <CardTitle>Needs attention</CardTitle>
        <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {data.needs_attention.map((item) => (
            <li key={item.label}>
              <Link href={item.href} className="flex h-full items-center justify-between gap-3 rounded-btn border border-line px-4 py-3 text-sm text-navy hover:bg-cream">
                {item.label}
                <span className={cn("font-display text-xl font-bold", item.count ? "text-terracotta" : "text-muted")}>{item.count}</span>
              </Link>
            </li>
          ))}
        </ul>
      </Card>

      <div className="grid gap-6 xl:grid-cols-2">
        <Card>
          <CardTitle action={<Link href="/admin/orders" className="text-sm font-semibold text-violet">All orders</Link>}>Orders by stage</CardTitle>
          <Bars
            empty="No orders yet."
            items={Object.entries(data.orders_by_status).map(([status, value]) => ({ label: ORDER_STATUS[status]?.staff ?? words(status), value }))}
          />
        </Card>
        <Card>
          <CardTitle action={<Link href="/admin/finance" className="text-sm font-semibold text-violet">Margins</Link>}>Client payments, last six months</CardTitle>
          <Bars
            empty="No confirmed payments in this period."
            items={data.revenue.map((m) => ({
              label: new Date(`${m.month}-15`).toLocaleDateString("en-US", { month: "short", year: "numeric" }),
              value: Number(m.amount),
              display: money(m.amount, m.currency),
            }))}
          />
        </Card>
      </div>

      <Card>
        <CardTitle>Deadlines in the next 48 hours</CardTitle>
        {data.deadlines.length === 0 ? (
          <EmptyState icon={CalendarClock} title="No urgent deadlines" description="Active tasks due soon or overdue appear here." />
        ) : (
          <DataTable headers={["Order", "Task", "Worker", "Due", "State"]}>
            {data.deadlines.map((d) => (
              <tr key={`${d.order_id}-${d.role}-${d.due_at}`}>
                <td><Link href={`/admin/orders/${d.order_id}`} className="font-semibold text-violet">{d.reference}</Link></td>
                <td>{taskType(d.role)}</td>
                <td>{d.worker ?? "Unassigned"}</td>
                <td>{dateTime(d.due_at)}</td>
                <td><Badge tone={d.overdue ? "error" : "warning"}>{d.overdue ? "Overdue" : "Due soon"}</Badge></td>
              </tr>
            ))}
          </DataTable>
        )}
      </Card>

      {data.payroll.length > 0 && (
        <Card>
          <CardTitle action={<Link href="/admin/finance?tab=payroll" className="text-sm font-semibold text-violet">Payroll</Link>}>Worker pay by status</CardTitle>
          <DataTable headers={["Currency", ...Object.keys(data.payroll[0]).filter((k) => k !== "currency").map(words)]}>
            {data.payroll.map((row) => (
              <tr key={row.currency}>
                <td className="font-semibold">{row.currency}</td>
                {Object.entries(row).filter(([k]) => k !== "currency").map(([k, v]) => <td key={k} className="tabular-nums">{money(v, row.currency)}</td>)}
              </tr>
            ))}
          </DataTable>
        </Card>
      )}
    </div>
  );
}
