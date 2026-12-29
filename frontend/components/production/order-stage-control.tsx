"use client";

import { useState } from "react";
import { Button } from "@/components/ui/primitives";
import { InlineError } from "@/components/ui/states";
import { inputClass } from "@/components/ui/data-table";
import { operationsApi } from "@/lib/api/operations";
import { errorMessage } from "@/lib/api/worker";
import { STAGES } from "@/lib/order-labels";

/** Lets an admin pick the stage the client sees. */
export function OrderStageControl({ orderId, stage, payment, onChanged, compact = false, invoiceSent = true, onInvoice }: { orderId: string; stage: string; payment?: string | null; onChanged: () => void; compact?: boolean; invoiceSent?: boolean; onInvoice?: () => void }) {
  const [choice, setChoice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const value = choice ?? stage;
  const needsInvoice = !invoiceSent && value !== stage && ["awaiting_payment", "finalised"].includes(value);

  async function save() {
    setBusy(true); setError(null); setSaved(false);
    try { await operationsApi.setStage(orderId, value); setSaved(true); setChoice(null); onChanged(); }
    catch (e) { setError(errorMessage(e)); }
    finally { setBusy(false); }
  }
  return (
    <div className="space-y-3 text-sm text-navy">
      <div className="flex flex-wrap items-end gap-3">
        <label className="min-w-48 flex-1"><span className={compact ? "sr-only" : undefined}>Stage the client sees</span>
          <select value={value} disabled={busy} onChange={(e) => { setChoice(e.target.value); setSaved(false); setError(null); }} className={inputClass}>
            {STAGES.map((s, i) => <option key={s.key} value={s.key}>{i + 1}. {s.label}</option>)}
          </select>
        </label>
        <Button className={compact ? "px-3 py-2" : undefined} disabled={busy || value === stage || needsInvoice} onClick={() => void save()}>{busy ? "Updating…" : compact ? "Update" : "Update stage"}</Button>
      </div>
      {needsInvoice && (
        <p className="flex flex-wrap items-center justify-between gap-3 rounded-btn bg-warning-tint px-3 py-2.5 text-warning-ink">Send the client an invoice first.
          {onInvoice && <button type="button" onClick={onInvoice} className="font-semibold underline">Open invoice</button>}</p>
      )}
      {!needsInvoice && value === "finalised" && value !== stage && payment && payment !== "paid" && (
        <p className="rounded-btn bg-warning-tint px-3 py-2.5 text-warning-ink">Payment is required before finalising.</p>
      )}
      <InlineError message={error} />
      <p role="status" className={saved ? "font-semibold text-success-ink" : "sr-only"}>{saved && (compact ? "Updated" : "Stage updated. The client has been told.")}</p>
    </div>
  );
}
