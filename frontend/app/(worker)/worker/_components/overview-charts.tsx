"use client";

import { useEffect, useRef } from "react";
import { ArcElement, CategoryScale, Chart, DoughnutController, Filler, LinearScale, LineController, LineElement, PointElement, Tooltip } from "chart.js";
import type { Overview, AssignmentStatus } from "@/lib/api/worker-types";
import { statusMeta } from "@/lib/worker-labels";

Chart.register(ArcElement, CategoryScale, DoughnutController, Filler, LinearScale, LineController, LineElement, PointElement, Tooltip);
const statuses: AssignmentStatus[] = ["in_progress", "returned", "submitted_qa", "waiting_approval", "offered", "completed", "declined"];
const dayFmt = new Intl.DateTimeFormat("en-US", { weekday: "short", timeZone: "UTC" });
const panel = "min-w-0 rounded-2xl border border-line/70 bg-surface p-4";

export function OverviewCharts({ daily, counts }: { daily: Overview["daily_output"]; counts: Overview["status_counts"] }) {
  const activityRef = useRef<HTMLCanvasElement>(null);
  const statusRef = useRef<HTMLCanvasElement>(null);
  const slices = statuses.filter(status => (counts[status] ?? 0) > 0);
  const total = slices.reduce((sum, status) => sum + (counts[status] ?? 0), 0);
  const minutes = daily.reduce((sum, day) => sum + day.audio_minutes, 0);

  useEffect(() => {
    let dispose = () => {};
    const draw = () => {
      dispose();
      if (!activityRef.current) return;
      const styles = getComputedStyle(document.documentElement);
      const color = (name: string) => styles.getPropertyValue(`--color-${name}`).trim();
      const animation = window.matchMedia("(prefers-reduced-motion: reduce)").matches ? false as const : { duration: 300 };
      const line = new Chart(activityRef.current, {
        type: "line",
        data: {
          labels: daily.map(day => dayFmt.format(new Date(`${day.date}T00:00:00Z`))),
          datasets: [{ label: "Audio minutes", data: daily.map(day => day.audio_minutes), borderColor: color("violet"),
            backgroundColor: color("violet") + "18", fill: true, borderWidth: 2, tension: 0.25, pointRadius: 2.5, pointHoverRadius: 5 }],
        },
        options: {
          responsive: true, maintainAspectRatio: false, animation, interaction: { intersect: false, mode: "index" },
          plugins: { tooltip: { displayColors: false, callbacks: { label: item => `${item.parsed.y ?? 0} min submitted` } } },
          scales: {
            x: { grid: { display: false }, border: { display: false }, ticks: { color: color("muted"), font: { size: 10 }, maxRotation: 0 } },
            y: { beginAtZero: true, suggestedMax: 5, border: { display: false }, grid: { color: color("line-neutral") },
              ticks: { color: color("muted"), maxTicksLimit: 4, font: { size: 10 } } },
          },
        },
      });
      const shown = statuses.filter(status => (counts[status] ?? 0) > 0);
      const donut = statusRef.current && shown.length ? new Chart(statusRef.current, {
        type: "doughnut",
        data: { labels: shown.map(status => statusMeta[status].label), datasets: [{ data: shown.map(status => counts[status] ?? 0),
          backgroundColor: shown.map(status => statusMeta[status].color), borderWidth: 0, hoverOffset: 3 }] },
        options: { responsive: true, maintainAspectRatio: false, cutout: "80%", animation, layout: { padding: 4 },
          plugins: { tooltip: { callbacks: { label: item => `${item.label}: ${item.parsed}` } } } },
      }) : null;
      dispose = () => { line.destroy(); donut?.destroy(); };
    };
    draw();
    const observer = new MutationObserver(draw);
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
    return () => { observer.disconnect(); dispose(); };
  }, [daily, counts]);

  return <div className="grid gap-3 lg:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]">
    <section className={panel} aria-labelledby="output-title">
      <div className="mb-3 flex items-start justify-between gap-3"><div><h2 id="output-title" className="text-sm font-semibold text-navy">Audio submitted</h2><p className="mt-0.5 text-[11px] text-muted">Last 7 days · UTC</p></div>
        <span className="text-sm font-semibold tabular-nums text-navy">{Number(minutes.toFixed(1))}<span className="ml-1 text-[11px] font-normal text-muted">min</span></span></div>
      <div className="relative h-40 sm:h-44"><canvas ref={activityRef} role="img" aria-label={`Audio minutes submitted over the last seven days: ${daily.map(day => `${day.date}: ${day.audio_minutes}`).join(", ")}`} /></div>
      {minutes === 0 && <p className="mt-2 text-[11px] text-muted">No audio submitted this week.</p>}
    </section>
    <section className={panel} aria-labelledby="status-title">
      <div className="mb-4 flex items-center justify-between"><h2 id="status-title" className="text-sm font-semibold text-navy">Task status</h2><span className="text-[11px] text-muted">All assignments</span></div>
      {!total ? <div className="flex h-40 items-center justify-center text-xs text-muted">No assignments yet</div> : <div className="flex min-h-40 items-center gap-5">
        <div className="relative size-28 shrink-0"><canvas ref={statusRef} role="img" aria-label={`Task status: ${slices.map(status => `${statusMeta[status].label}: ${counts[status]}`).join(", ")}`} />
          <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center"><span className="text-2xl font-semibold tabular-nums text-navy">{total}</span><span className="text-[10px] text-muted">tasks</span></div></div>
        <ul className="min-w-0 flex-1 space-y-2.5">{slices.map(status => <li key={status} className="flex items-center gap-2 text-xs text-navy-soft"><span className="size-1.5 shrink-0 rounded-full" style={{ backgroundColor: statusMeta[status].color }} aria-hidden /><span className="flex-1">{statusMeta[status].label}</span><span className="font-semibold tabular-nums text-navy">{counts[status]}</span></li>)}</ul>
      </div>}
    </section>
  </div>;
}
