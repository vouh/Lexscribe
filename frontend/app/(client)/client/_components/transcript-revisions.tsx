"use client";

import { useState } from "react";
import { ChevronDown } from "lucide-react";
import { Button, Card } from "@/components/ui/primitives";
import { inputClass } from "@/components/ui/data-table";
import { InlineError } from "@/components/ui/states";
import { productionApi, type Order } from "@/lib/api/production";
import { errorMessage } from "@/lib/api/worker";
import { words } from "@/lib/order-labels";

/** Past correction requests and the form for a new one, closed until it is needed. */
export function TranscriptRevisions({ order, onSent }: { order: Order; onSent: () => void }) {
  return <Card>
    <details className="group text-sm text-navy">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-3 [&::-webkit-details-marker]:hidden">
        <h2 className="font-display text-lg font-semibold">Revisions</h2><ChevronDown className="size-4 text-muted transition-transform group-open:rotate-180" aria-hidden />
      </summary>
      <RevisionForm order={order} onSent={onSent} />
    </details>
  </Card>;
}

function RevisionForm({ order, onSent }: { order: Order; onSent: () => void }) {
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  const revisions = order.revisions ?? [];
  const pending = revisions.some((r) => ["requested", "approved"].includes(r.status));
  return <div className="space-y-3 pt-4">
    {revisions.length > 0 && <ul className="space-y-3">{revisions.map((r) => <li key={r.id}>
      <p className="whitespace-pre-wrap break-words">{r.reason}</p>
      <p className="mt-1 text-xs text-muted">{words(r.status)}{r.decision_notes ? ` · ${r.decision_notes}` : ""}</p>
    </li>)}</ul>}
    {order.stage === "finalised" && !pending ? <form className="space-y-3" onSubmit={async (event) => {
      event.preventDefault(); setBusy(true); setFailure(null); setSent(false);
      try { await productionApi.revision(order.id, reason); setReason(""); setSent(true); onSent(); }
      catch (cause) { setFailure(errorMessage(cause)); }
      finally { setBusy(false); }
    }}>
      <label className="block">What should we correct?
        <textarea required minLength={10} rows={3} value={reason} onChange={(event) => setReason(event.target.value)} className={inputClass} />
      </label>
      <Button disabled={busy}>{busy ? "Sending…" : "Request revision"}</Button>
    </form> : <p className="text-xs text-muted">{pending ? "Revision in progress." : "Revisions are available after final delivery."}</p>}
    <InlineError message={failure} />
    {sent && <p role="status" className="text-xs text-success-ink">Revision requested.</p>}
  </div>;
}
