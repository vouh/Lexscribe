"use client";

import { useEffect, useRef, useState } from "react";
import { Check, Route, X } from "lucide-react";
import { ErrorState, LoadingRows } from "@/components/ui/states";
import { productionApi, type Order } from "@/lib/api/production";
import { useResource } from "@/lib/api/use-resource";
import { dateTime, STAGES } from "@/lib/order-labels";
import { cn } from "@/lib/utils";

/** Opens an order's progress in a dialog, so pages can lead with its details. */
export function TrackButton({ order, className }: { order: Pick<Order, "id" | "reference" | "matter_name">; className?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" aria-label={`Track ${order.matter_name || order.reference}`} onClick={() => setOpen(true)}
        className={cn("inline-flex items-center justify-center gap-1.5 rounded-btn bg-amber px-3 py-1.5 text-xs font-semibold text-on-accent hover:bg-amber-hover", className)}>
        <Route className="size-4" aria-hidden />Track
      </button>
      {open && <TrackDialog order={order} onClose={() => setOpen(false)} />}
    </>
  );
}

function TrackDialog({ order, onClose }: { order: Pick<Order, "id" | "reference" | "matter_name">; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const stepsRef = useRef<HTMLDivElement>(null);
  // Fetched on opening, so the stage is current even if the page has been open a while.
  const { data, error, loading, reload } = useResource(() => productionApi.order(order.id), [order.id]);
  useEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);
  const at = STAGES.findIndex((s) => s.key === data?.stage);
  const finished = at === STAGES.length - 1;
  useEffect(() => {
    stepsRef.current?.querySelector('[aria-current="step"]')?.scrollIntoView({ block: "nearest", inline: "center" });
  }, [data?.stage]);
  return (
    <dialog ref={ref} aria-labelledby="track-title" onCancel={(e) => { e.preventDefault(); onClose(); }}
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
      className="fixed inset-0 m-auto max-h-[88dvh] w-[calc(100%-2rem)] max-w-6xl overflow-y-auto rounded-card border border-line bg-surface p-0 text-left text-navy shadow-xl backdrop:bg-black/45">
      <div className="sticky top-0 z-10 flex items-start justify-between gap-3 border-b border-line bg-surface px-5 py-4">
        <div className="min-w-0"><h2 id="track-title" className="font-display text-xl font-semibold">Order progress</h2><p className="mt-0.5 text-sm break-words whitespace-normal text-muted">{order.matter_name || order.reference}</p></div>
        <button type="button" aria-label="Close progress" onClick={onClose} className="rounded-btn p-2 text-muted hover:bg-cream"><X className="size-5" /></button>
      </div>
      <div className="p-5 whitespace-normal">
        {loading && !data ? <LoadingRows rows={6} /> : error || !data ? <ErrorState error={error} onRetry={reload} /> : <>
          <div ref={stepsRef} role="region" aria-label="Order progress steps" tabIndex={0} className="overflow-x-auto pb-2 focus-visible:outline-2 focus-visible:outline-violet">
          <ol aria-label="Stages" className="flex min-w-[800px] py-2">
            {STAGES.map(({ key, label }, i) => {
              const done = i < at || finished;
              const now = i === at && !finished;
              return (
                <li key={key} aria-current={i === at ? "step" : undefined} className="relative flex min-w-0 flex-1 flex-col items-center gap-2 px-1 text-center">
                  {i < STAGES.length - 1 && <span aria-hidden className={cn("absolute left-1/2 top-3.5 h-0.5 w-full -translate-y-1/2", i < at ? "bg-success" : "bg-line")} />}
                  <span aria-hidden className={cn("relative z-10 grid size-7 shrink-0 place-items-center rounded-full border-2 text-xs font-bold tabular-nums", done ? "border-success bg-success text-white" : now ? "border-amber bg-amber text-on-accent" : "border-line bg-surface text-muted")}>{done ? <Check className="size-4" /> : i + 1}</span>
                  <span className={cn("max-w-24 text-xs leading-5", now ? "font-bold" : done ? "font-medium" : "text-muted")}>{label}{now && <span className="block text-[10px] font-normal text-muted">Now</span>}{done && <span className="sr-only"> (done)</span>}</span>
                </li>
              );
            })}
          </ol>
          </div>
          {!!data.timeline?.length && (
            <details className="mt-5 border-t border-line-neutral pt-4 text-sm">
              <summary className="w-fit cursor-pointer font-semibold">History</summary>
              <ol className="mt-3 space-y-2">{data.timeline.map((event, i) => <li key={i}>{event.label}<span className="block text-xs text-muted">{dateTime(event.at)}</span></li>)}</ol>
            </details>
          )}
        </>}
      </div>
    </dialog>
  );
}
