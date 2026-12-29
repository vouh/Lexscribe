"use client";

import { useState } from "react";
import { Undo2 } from "lucide-react";
import { Badge, Button, Card } from "@/components/ui/primitives";
import { Modal } from "@/components/ui/modal";
import { inputClass } from "@/components/ui/data-table";
import { InlineError } from "@/components/ui/states";
import { productionApi, type Order } from "@/lib/api/production";
import { errorMessage } from "@/lib/api/worker";

const STATUS: Record<string, { label: string; tone: "warning" | "success" | "neutral" }> = {
  requested: { label: "Sent to us", tone: "warning" }, approved: { label: "Being corrected", tone: "warning" },
  completed: { label: "Corrected", tone: "success" }, rejected: { label: "Not changed", tone: "neutral" },
};

/** Send the transcript back with the changes it needs. Earlier returns are listed below. */
export function TranscriptRevisions({ order, onSent }: { order: Order; onSent: () => void }) {
  const [writing, setWriting] = useState(false);
  const revisions = order.revisions ?? [];
  const pending = revisions.some((r) => ["requested", "approved"].includes(r.status));
  return <Card className="text-sm text-navy">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h2 className="font-display text-lg font-semibold">Changes</h2>
      <Button variant="secondary" disabled={pending} onClick={() => setWriting(true)}><Undo2 className="size-4" aria-hidden />{pending ? "Being corrected" : "Return for changes"}</Button>
    </div>
    {revisions.length > 0 && <ul className="mt-4 divide-y divide-line-neutral border-t border-line-neutral">{revisions.map((r) => <li key={r.id} className="flex items-start justify-between gap-4 py-3 last:pb-0">
      <div className="min-w-0"><p className="whitespace-pre-wrap break-words">{r.reason}</p>{r.decision_notes && <p className="mt-1 text-xs text-muted">{r.decision_notes}</p>}</div>
      <Badge tone={STATUS[r.status]?.tone ?? "neutral"}>{STATUS[r.status]?.label ?? r.status}</Badge>
    </li>)}</ul>}
    {writing && <ReturnForm order={order} onClose={() => setWriting(false)} onSent={() => { setWriting(false); onSent(); }} />}
  </Card>;
}

function ReturnForm({ order, onClose, onSent }: { order: Order; onClose: () => void; onSent: () => void }) {
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  return <Modal title="Return for changes" subtitle={order.matter_name || undefined} onClose={() => { if (!busy) onClose(); }}>
    <form className="space-y-4 text-sm text-navy" onSubmit={async (event) => {
      event.preventDefault(); setBusy(true); setFailure(null);
      try { await productionApi.revision(order.id, reason.trim()); onSent(); }
      catch (cause) { setFailure(errorMessage(cause)); setBusy(false); }
    }}>
      <label className="block font-medium">What should we change?
        <textarea required autoFocus minLength={10} rows={6} value={reason} onChange={(event) => setReason(event.target.value)} placeholder="Page and line, and what it should say" className={inputClass} />
      </label>
      <InlineError message={failure} />
      <div className="flex justify-end gap-3"><Button type="button" variant="secondary" disabled={busy} onClick={onClose}>Cancel</Button><Button disabled={busy || reason.trim().length < 10}>{busy ? "Sending…" : "Send back"}</Button></div>
    </form>
  </Modal>;
}
