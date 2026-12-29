"use client";

import Link from "next/link";
import { useState } from "react";
import { ArrowRight, CircleAlert, CircleCheck, Info, TriangleAlert } from "lucide-react";
import { DataTable } from "@/components/ui/data-table";
import { Card } from "@/components/ui/primitives";
import { ErrorCard, LoadingCard } from "@/components/ui/states";
import { TrendChart } from "@/components/ui/trend-chart";
import { analyticsApi, type Finding, type Metric } from "@/lib/api/analytics";
import { useResource } from "@/lib/api/use-resource";
import { money } from "@/lib/order-labels";
import { cn } from "@/lib/utils";

const LOOK = {
  bad: { icon: CircleAlert, label: "Important", style: "bg-error-tint text-error" },
  warning: { icon: TriangleAlert, label: "Watch", style: "bg-warning-tint text-warning-ink" },
  good: { icon: CircleCheck, label: "Going well", style: "bg-success-tint text-success-ink" },
  info: { icon: Info, label: "Good to know", style: "bg-info-tint text-info" },
};
const TONES = ["text-chart-2", "text-chart-5"];
const heading = "mb-4 text-sm font-semibold text-navy";
const number = "tabular-nums whitespace-nowrap";
const axisMoney = (amount: number) => new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", notation: "compact", maximumFractionDigits: 1 }).format(amount);

function shown(kind: Metric["kind"], value: Metric["value"]) {
  if (value === null) return "—";
  if (kind === "money") return money(value);
  if (kind === "percent") return `${value}%`;
  if (kind === "hours") return Number(value) < 48 ? `${value} hours` : `${(Number(value) / 24).toFixed(1)} days`;
  return String(value);
}

/** `plain` drops the red and green, which cannot be read on the amber cards. */
function Change({ metric, plain }: { metric: Metric; plain?: boolean }) {
  const { better, kind, value, before } = metric;
  // A share or a score moves by points. A percentage of a percentage would confuse.
  const points = kind === "percent" || kind === "score";
  const change = !points ? metric.change : value === null || before === null ? null : Math.round((Number(value) - Number(before)) * 10) / 10;
  if (change === null) return <span className={cn(!plain && "text-muted")}>—</span>;
  if (!change) return <span className={cn(!plain && "text-muted")}>No change</span>;
  const good = better && (change > 0) === (better === "up");
  return <span className={cn("font-semibold", plain ? "" : !better ? "text-navy" : good ? "text-success-ink" : "text-error")}>{change > 0 ? "Up" : "Down"} {Math.abs(change)}{points ? (Math.abs(change) === 1 ? " point" : " points") : "%"}</span>;
}

function FindingRow({ finding, text }: { finding: Finding; text?: string }) {
  const { icon: Icon, label, style } = LOOK[finding.tone];
  return <li className="flex gap-3 py-4 first:pt-0 last:pb-0">
    <span className={cn("grid size-9 shrink-0 place-items-center rounded-xl", style)}><Icon className="size-4" aria-hidden /></span>
    <div className="min-w-0 flex-1 text-sm">
      <h3 className="font-semibold text-navy">{finding.title}<span className="ml-2 text-xs font-normal text-muted">{label}</span></h3>
      <p className="mt-1 break-words text-navy">{text ?? finding.text}</p>
      {finding.action && (finding.href
        ? <Link href={finding.href} className="mt-1 inline-flex items-center gap-1 font-semibold text-violet hover:underline">{finding.action}<ArrowRight className="size-3.5 shrink-0" aria-hidden /></Link>
        : <p className="mt-1 font-semibold text-navy">{finding.action}</p>)}
    </div>
  </li>;
}

/** Shown at once in our own words. Clearer wording replaces them when it arrives, and is only asked for once this is open. */
function Findings({ area, query, findings }: { area: "finance" | "all"; query: string; findings: Finding[] }) {
  const { data } = useResource(() => analyticsApi.wording(area, query), [area, query]);
  return <ul className="mt-4 divide-y divide-line-neutral">{findings.map((f) => <FindingRow key={f.id} finding={f} text={data?.texts[f.id]} />)}</ul>;
}

/** The figures, then what they mean. `finance` covers money only; `all` covers everything the person may see. */
export function AnalyticsBoard({ area, query }: { area: "finance" | "all"; query: string }) {
  const { data, error, loading, reload } = useResource(() => analyticsApi.analyse(area, query), [area, query]);
  const [open, setOpen] = useState(false);
  if (loading) return <LoadingCard rows={5} />;
  if (error || !data) return <ErrorCard error={error} onRetry={reload} />;
  const { period, metrics, findings, graphs, clients, orders, workers } = data;

  return <div className="space-y-3" aria-busy={loading}>
    <div className="grid grid-cols-2 gap-2 lg:grid-cols-3 xl:grid-cols-6">
      {metrics.filter(m => ["collected", "kept", "placed", "delivered", "tasks", "score"].includes(m.key)).map(m => <div key={m.key} className="rounded-xl border border-amber bg-amber px-4 py-3 text-on-accent">
        <p className="text-xs">{m.label}</p><p className="mt-1 text-xl font-semibold tabular-nums">{shown(m.kind, m.value)}</p>
        {period.compared && <p className="mt-1 text-xs"><Change metric={m} plain /></p>}
      </div>)}
    </div>

    <div className="grid gap-4 xl:grid-cols-2">
      {graphs.map((graph) => <Card key={graph.title} className="min-w-0 xl:last:odd:col-span-2">
        <h2 className={heading}>{graph.title}</h2>
        <TrendChart label={graph.title} labels={graph.labels} axisLabels={graph.short} height={190}
          series={graph.series.map((s, i) => ({ ...s, tone: TONES[i] }))}
          {...(graph.kind === "money" ? { format: (value: number) => money(value), axis: axisMoney } : {})} />
      </Card>)}
    </div>

    <Card>
      <details><summary className="cursor-pointer text-sm font-semibold text-navy">All figures</summary>
      <div className="mt-3">
      <DataTable headers={period.compared ? ["", "This period", period.before ?? "Period before", "Change"] : ["", "Total"]} minWidth={period.compared ? 560 : 320}>
        {metrics.map((m) => <tr key={m.key}><td>{m.label}</td><td className={cn(number, "font-semibold")}>{shown(m.kind, m.value)}</td>
          {period.compared && <><td className={number}>{shown(m.kind, m.before)}</td><td className={number}><Change metric={m} /></td></>}</tr>)}
        {data.forecast && <tr><td>Expected by the end of the month</td><td className={cn(number, "font-semibold")}>{money(data.forecast.expected)}</td>
          <td className={number} colSpan={period.compared ? 2 : 1}>{money(data.forecast.low)} to {money(data.forecast.high)}</td></tr>}
      </DataTable></div></details>
    </Card>

    {(!!clients?.length || !!orders?.length) && <div className="grid gap-4 xl:grid-cols-2">
      {!!clients?.length && <Card className="min-w-0">
        <h2 className={heading}>Clients who paid the most</h2>
        <DataTable headers={["Client", "Paid", "Share"]} minWidth={420}>
          {clients.map((c) => <tr key={c.client}><td className="break-words">{c.client}</td><td className={number}>{money(c.amount)}</td>
            <td><span className="flex items-center gap-3"><span aria-hidden className="h-2 w-24 overflow-hidden rounded-pill bg-line-neutral"><span className="block h-full rounded-pill bg-chart-2" style={{ width: `${c.share}%` }} /></span><span className={number}>{c.share}%</span></span></td></tr>)}
        </DataTable>
      </Card>}
      {!!orders?.length && <Card className="min-w-0">
        <h2 className={heading}>Orders with the lowest profit</h2>
        <DataTable headers={["Order", "Client price", "Profit", "Share kept"]} minWidth={480}>
          {orders.map((o) => <tr key={o.id}><td className="max-w-60"><Link href={`/admin/orders/${o.id}`} className="font-semibold break-words text-violet hover:underline">{o.name}</Link></td>
            <td className={number}>{money(o.price)}</td><td className={cn(number, "font-semibold", Number(o.profit) < 0 && "text-error")}>{money(o.profit)}</td><td className={number}>{o.pct === null ? "—" : `${o.pct}%`}</td></tr>)}
        </DataTable>
      </Card>}
    </div>}

    {!!workers?.length && <Card>
      <h2 className={heading}>Experts</h2>
      <DataTable headers={["Expert", "Finished", "On time", "Review score", "Not passed", "Working on", "Late now"]} minWidth={760}>
        {workers.map((w) => <tr key={w.id}><td className="font-semibold">{w.worker}</td><td className={number}>{w.done}</td><td className={number}>{w.on_time === null ? "—" : `${w.on_time}%`}</td>
          <td className={number}>{w.score ?? "—"}</td><td className={number}>{w.not_passed}</td><td className={number}>{w.working}</td><td className={cn(number, w.late > 0 && "font-semibold text-error")}>{w.late}</td></tr>)}
      </DataTable>
    </Card>}
    <Card><details onToggle={(e) => setOpen(e.currentTarget.open)}><summary className="cursor-pointer text-sm font-semibold text-navy">Insights · {findings.length}</summary>
      {open && <Findings area={area} query={query} findings={findings} />}
      {!findings.length && <p className="mt-3 text-sm text-muted">No findings in this period.</p>}
    </details></Card>
  </div>;
}
