"use client";

import { useState } from "react";
import { InlineError } from "@/components/ui/states";
import { operationsApi, type ClientDownload } from "@/lib/api/operations";
import { errorMessage } from "@/lib/api/worker";
import { cn } from "@/lib/utils";

const MODES: [ClientDownload, string, string][] = [
  ["auto", "After payment", "Opens once the invoice is paid"],
  ["on", "On", "The client can download now, paid or not"],
  ["off", "Off", "The client can't see the file"],
];

/** Whether the client can open and download this order's transcript. */
export function ClientDownloadSwitch({ orderId, mode, onChanged }: { orderId: string; mode: ClientDownload; onChanged: () => void }) {
  const [busy, setBusy] = useState<ClientDownload | null>(null);
  const [error, setError] = useState<string | null>(null);
  async function choose(next: ClientDownload) {
    if (next === mode || busy) return;
    setBusy(next); setError(null);
    try { await operationsApi.setDownload(orderId, next); onChanged(); }
    catch (e) { setError(errorMessage(e)); }
    finally { setBusy(null); }
  }
  return <div>
    <div role="group" aria-label="Client download" className="flex flex-wrap items-center gap-2 text-xs text-navy">
      <span className="text-muted">Client download</span>
      <span className="inline-flex rounded-btn border border-line p-0.5">
        {MODES.map(([key, label, hint]) => <button key={key} type="button" title={hint} aria-pressed={mode === key} disabled={busy !== null} onClick={() => void choose(key)}
          className={cn("rounded-btn px-3 py-1.5 font-semibold transition-colors disabled:opacity-60", mode === key ? "bg-amber text-on-accent" : "hover:bg-cream", busy === key && "animate-pulse")}>{label}</button>)}
      </span>
    </div>
    <InlineError message={error} />
  </div>;
}
