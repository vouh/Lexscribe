"use client";

import { useEffect, useRef } from "react";
import { ArcElement, BarController, BarElement, CategoryScale, Chart, DoughnutController, LinearScale, Tooltip, type ChartConfiguration } from "chart.js";
import { Card } from "@/components/ui/primitives";
import type { FinanceSummary } from "@/lib/api/operations";
import { money } from "@/lib/order-labels";

Chart.register(ArcElement, BarController, BarElement, CategoryScale, DoughnutController, LinearScale, Tooltip);

type Paint = (name: string) => string;
const shortMoney = (amount: number) => new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", notation: "compact", maximumFractionDigits: 1 }).format(amount);
const dateName = (date: string, options: Intl.DateTimeFormatOptions) => new Date(date).toLocaleDateString("en-US", { ...options, timeZone: "UTC" });

/** Draws a Chart.js graph in the theme's colours, and again when the theme changes. `build` must be stable between renders. */
function Graph({ label, build, className }: { label: string; build: (color: Paint) => ChartConfiguration; className: string }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const latest = useRef(build);
  useEffect(() => {
    latest.current = build;
    let chart: Chart | undefined;
    const draw = () => {
      chart?.destroy();
      if (!canvas.current) return;
      const styles = getComputedStyle(document.documentElement);
      const config = latest.current((name) => styles.getPropertyValue(`--color-${name}`).trim());
      const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      chart = new Chart(canvas.current, { ...config, options: { ...config.options, responsive: true, maintainAspectRatio: false, animation: still ? false : { duration: 300 } } });
    };
    draw();
    const observer = new MutationObserver(draw);
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
    return () => { observer.disconnect(); chart?.destroy(); };
  }, [build]);
  return <div className={`relative ${className}`}><canvas ref={canvas} role="img" aria-label={label} /></div>;
}

function Key({ items }: { items: { label: string; color: string; value?: string }[] }) {
  return (
    <ul className="space-y-2 text-xs text-navy">
      {items.map((item) => (
        <li key={item.label} className="flex items-center gap-2">
          <span aria-hidden className="size-2.5 shrink-0 rounded-full" style={{ background: `var(--color-${item.color})` }} />
          <span className="flex-1">{item.label}</span>
          {item.value && <strong className="tabular-nums">{item.value}</strong>}
        </li>
      ))}
    </ul>
  );
}

const title = "text-sm font-semibold text-navy";
const usd = (amounts: { currency: string; amount: string }[]) => Number(amounts.find((a) => a.currency === "USD")?.amount ?? 0);

const cashFlow = ({ timeline, unit }: FinanceSummary) => (color: Paint): ChartConfiguration => {
  const long = timeline.length > 12;
  const bar = { borderRadius: 4, maxBarThickness: 22, categoryPercentage: 0.7, barPercentage: 0.9 };
  return {
    type: "bar",
    data: {
      labels: timeline.map((t) => dateName(t.date, unit === "day" ? { month: "short", day: "numeric" } : long ? { month: "short", year: "2-digit" } : { month: "short" })),
      datasets: [
        { label: "Collected from clients", data: timeline.map((t) => Number(t.received)), backgroundColor: color("chart-5"), ...bar },
        { label: "Paid to workers", data: timeline.map((t) => Number(t.paid_out)), backgroundColor: color("chart-2"), ...bar },
      ],
    },
    options: {
      interaction: { intersect: false, mode: "index" },
      plugins: { tooltip: { callbacks: { label: (item) => ` ${item.dataset.label}: ${money(item.parsed.y ?? 0)}` } } },
      scales: {
        x: { grid: { display: false }, border: { display: false }, ticks: { color: color("muted"), maxRotation: 0, autoSkipPadding: 12 } },
        y: { beginAtZero: true, suggestedMax: 10, border: { display: false }, grid: { color: color("line-neutral") }, ticks: { color: color("muted"), maxTicksLimit: 5, callback: (value) => shortMoney(Number(value)) } },
      },
    },
  };
};

const collection = (parts: { label: string; color: string; amount: number }[]) => (color: Paint): ChartConfiguration<"doughnut"> => ({
  type: "doughnut",
  data: { labels: parts.map((p) => p.label), datasets: [{ data: parts.map((p) => p.amount), backgroundColor: parts.map((p) => color(p.color)), borderColor: color("surface"), borderWidth: 2 }] },
  options: { cutout: "74%", plugins: { tooltip: { callbacks: { label: (item) => ` ${item.label}: ${money(item.parsed)}` } } } },
});

const workerPay = (bars: { label: string; amount: number }[]) => (color: Paint): ChartConfiguration => ({
  type: "bar",
  data: { labels: bars.map((b) => b.label), datasets: [{ data: bars.map((b) => b.amount), backgroundColor: color("chart-2"), borderRadius: 4, maxBarThickness: 22 }] },
  options: {
    indexAxis: "y",
    plugins: { tooltip: { displayColors: false, callbacks: { label: (item) => money(item.parsed.x ?? 0) } } },
    scales: {
      x: { beginAtZero: true, suggestedMax: 10, border: { display: false }, grid: { color: color("line-neutral") }, ticks: { color: color("muted"), maxTicksLimit: 4, callback: (value) => shortMoney(Number(value)) } },
      y: { grid: { display: false }, border: { display: false }, ticks: { color: color("navy") } },
    },
  },
});

export function FinanceCharts({ data }: { data: FinanceSummary }) {
  const { clients, workers, timeline } = data;
  const parts = [
    { label: "Collected", color: "chart-5", amount: Number(clients.billed_collected) },
    { label: "Can be paid now", color: "chart-1", amount: Number(clients.due_now) },
    { label: "Due when the work is ready", color: "chart-3", amount: Number(clients.due_later) },
  ];
  const bars = [
    { label: "Paid", amount: usd(workers.paid) },
    { label: "Owed now", amount: usd(workers.owed) },
    { label: "Not approved yet", amount: usd(workers.in_progress) },
  ];
  const billed = Number(clients.billed);
  const share = billed ? Math.round((Number(clients.billed_collected) / billed) * 100) : 0;
  const moved = timeline.some((t) => Number(t.received) || Number(t.paid_out));
  const other = [...workers.paid, ...workers.owed, ...workers.in_progress].some((a) => a.currency !== "USD");

  return (
    <div className="space-y-4">
      <Card className="min-w-0">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <h2 className={title}>Money in and out</h2>
          <div className="[&_ul]:flex [&_ul]:flex-wrap [&_ul]:gap-4 [&_ul]:space-y-0"><Key items={[{ label: "Collected from clients", color: "chart-5" }, { label: "Paid to workers", color: "chart-2" }]} /></div>
        </div>
        <Graph className="h-64" build={cashFlow(data)} label={`Money in and out. ${timeline.filter((t) => Number(t.received) || Number(t.paid_out)).map((t) => `${t.date}: ${money(t.received)} in, ${money(t.paid_out)} out`).join("; ") || "Nothing yet"}`} />
        {!moved && <p className="mt-2 text-xs text-muted">No payments in this period.</p>}
      </Card>
      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="min-w-0">
          <h2 className={title}>How much we have collected</h2>
          <p className="mb-4 text-xs text-muted">Orders placed in this period</p>
          {billed ? <div className="flex flex-wrap items-center gap-6">
            <div className="relative size-40 shrink-0">
              <Graph className="size-40" build={collection(parts)} label={parts.map((p) => `${p.label}: ${money(p.amount)}`).join(", ")} />
              <div aria-hidden className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center"><span className="text-2xl font-semibold tabular-nums text-navy">{share}%</span><span className="text-xs text-muted">collected</span></div>
            </div>
            <div className="min-w-48 flex-1"><Key items={parts.map((p) => ({ ...p, value: money(p.amount) }))} /></div>
          </div> : <p className="py-10 text-center text-sm text-muted">No priced orders in this period.</p>}
        </Card>
        <Card className="min-w-0">
          <h2 className={title}>Worker pay</h2>
          <p className="mb-4 text-xs text-muted">Paid in this period. The other two are as of today.</p>
          <Graph className="h-40" build={workerPay(bars)} label={bars.map((b) => `${b.label}: ${money(b.amount)}`).join(", ")} />
        </Card>
      </div>
      {other && <p className="text-xs text-muted">Graphs show US dollars only. Worker pay in other currencies is in the totals and lists.</p>}
    </div>
  );
}
