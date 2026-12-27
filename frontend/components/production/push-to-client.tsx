"use client";

import { useState } from "react";
import { Check, Eye, Send } from "lucide-react";
import { DocumentViewer } from "@/components/documents/document-viewer";
import { Button } from "@/components/ui/primitives";
import { InlineError } from "@/components/ui/states";
import { operationsApi } from "@/lib/api/operations";
import type { Delivery } from "@/lib/api/production";
import { errorMessage } from "@/lib/api/worker";
import { dateTime } from "@/lib/order-labels";

/** Check a finished transcript, then give it to the client. */
export function PushToClient({ orderId, reference, title, latest, payment, onChanged, compact = false }: { orderId: string; reference: string; title: string; latest: Delivery; payment?: string | null; onChanged: () => void; compact?: boolean }) {
  const [viewing, setViewing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const owes = !!payment && payment !== "paid";

  async function push() {
    setBusy(true); setError(null);
    try { await operationsApi.pushToClient(orderId); onChanged(); }
    catch (e) { setError(errorMessage(e)); }
    finally { setBusy(false); }
  }
  return (
    <div className="space-y-3 text-sm text-navy">
      <p role="status" className="flex items-center gap-2">
        {latest.pushed_at ? <><Check className="size-4 text-success-ink" aria-hidden />{compact ? `Sent · ${dateTime(latest.pushed_at)}` : `Pushed to the client on ${dateTime(latest.pushed_at)}.`}</> : compact ? `Version ${latest.version} · Ready` : `Version ${latest.version} is ready. The client can't see it yet.`}
      </p>
      {!latest.pushed_at && owes && <p className={compact ? "text-xs text-muted" : "text-muted"}>{compact ? "Payment required to open" : "The invoice isn't paid, so the client will be asked to pay before opening it."}</p>}
      <div className="flex flex-wrap gap-3">
        <Button variant="secondary" className={compact ? "px-3 py-2" : undefined} onClick={() => setViewing(true)}><Eye className="size-4" aria-hidden />{compact ? "View" : "Open document"}</Button>
        {!latest.pushed_at && <Button className={compact ? "px-3 py-2" : undefined} disabled={busy} onClick={() => void push()}><Send className="size-4" aria-hidden />{busy ? "Pushing…" : "Push to client"}</Button>}
      </div>
      <InlineError message={error} />
      {viewing && <DocumentViewer orderId={orderId} reference={reference} title={title} delivery={latest} onClose={() => setViewing(false)} />}
    </div>
  );
}
