"use client";

import { useState } from "react";
import { Check, Eye, Mail, Send } from "lucide-react";
import { DeliveryFiles } from "@/components/production/delivery-files";
import { ApplyTemplate } from "@/components/formats/apply-template";
import { DocumentViewer } from "@/components/documents/document-viewer";
import { Button } from "@/components/ui/primitives";
import { InlineError } from "@/components/ui/states";
import { operationsApi, type ClientDownload } from "@/lib/api/operations";
import type { Delivery } from "@/lib/api/production";
import { errorMessage } from "@/lib/api/worker";
import { useCan } from "@/lib/auth/access";
import { dateTime } from "@/lib/order-labels";

/** Check a finished transcript, then give it to the client. */
export function PushToClient({ orderId, reference, title, latest, payment, onChanged, compact = false, download = "auto", canOpen, invoiceSent = true }: { orderId: string; reference: string; title: string; latest: Delivery; payment?: string | null; onChanged: () => void; compact?: boolean; download?: ClientDownload; canOpen?: boolean; invoiceSent?: boolean }) {
  const canSend = useCan()("orders.send");
  const [viewing, setViewing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [emailing, setEmailing] = useState(false);
  const [emailed, setEmailed] = useState(false);
  const owes = !!payment && payment !== "paid" && download !== "on";
  const open = canOpen ?? !owes;

  async function push() {
    setBusy(true); setError(null);
    try { await operationsApi.pushToClient(orderId); onChanged(); }
    catch (e) { setError(errorMessage(e)); }
    finally { setBusy(false); }
  }
  async function email() {
    setEmailing(true); setError(null); setEmailed(false);
    try { await operationsApi.emailFinal(orderId); setEmailed(true); }
    catch (e) { setError(errorMessage(e)); }
    finally { setEmailing(false); }
  }
  return (
    <div className={compact ? "flex w-full flex-wrap items-center gap-x-8 gap-y-3 text-sm text-navy" : "space-y-3 text-sm text-navy"}>
      <p role="status" className={compact ? "flex min-w-52 flex-1 items-center gap-2" : "flex items-center gap-2"}>
        {latest.pushed_at ? <><Check className="size-4 text-success-ink" aria-hidden />{compact ? `Sent · ${dateTime(latest.pushed_at)}` : `Pushed to the client on ${dateTime(latest.pushed_at)}.`}</> : compact ? `Version ${latest.version}${latest.template ? ` · ${latest.template}` : ""} · Ready` : `Version ${latest.version} is ready. The client can't see it yet.`}
      </p>
      {download === "off" ? <p className={compact ? "order-2 w-full text-xs text-muted" : "text-muted"}>Client download is off</p> : !latest.pushed_at && !invoiceSent ? <p className={compact ? "order-2 w-full text-xs text-warning-ink" : "text-warning-ink"}>Send the invoice before pushing</p> : !latest.pushed_at && owes && <p className={compact ? "order-2 w-full text-xs text-muted" : "text-muted"}>{compact ? "Payment required to open" : "The invoice isn't paid, so the client will be asked to pay before opening it."}</p>}
      {latest.attachments.length > 0 && <div className={compact ? "order-2 w-full" : undefined}>
        <DeliveryFiles orderId={orderId} deliveryId={latest.id} files={latest.attachments} edit={{ locked: !!latest.pushed_at || !canSend, onChanged }} />
      </div>}
      {!latest.pushed_at && !compact && <p className="text-muted">{owes ? "Once it is paid, the finished files are also emailed to the client." : "Pushing also emails the finished files to the client."}</p>}
      {latest.emailed_at && <p className={compact ? "min-w-52 flex-1 text-xs text-muted" : "text-xs text-muted"}>Emailed · {dateTime(latest.emailed_at)}</p>}
      <div className={compact ? "flex flex-wrap gap-3 max-sm:w-full max-sm:*:flex-1 sm:ml-auto" : "flex flex-wrap gap-3"}>
        <Button variant="secondary" className={compact ? "px-3 py-2" : undefined} onClick={() => setViewing(true)}><Eye className="size-4" aria-hidden />{compact ? "View" : "Open document"}</Button>
        <ApplyTemplate orderId={orderId} onApplied={onChanged} className={compact ? "px-3 py-2" : undefined} />
        {canSend && !latest.pushed_at && <Button className={compact ? "px-3 py-2" : undefined} disabled={busy || !invoiceSent} onClick={() => void push()}><Send className="size-4" aria-hidden />{busy ? "Pushing…" : "Push to client"}</Button>}
        {canSend && latest.pushed_at && open && <Button variant="secondary" className={compact ? "px-3 py-2" : undefined} disabled={emailing} onClick={() => void email()}><Mail className="size-4" aria-hidden />{emailing ? "Sending…" : latest.emailed_at ? "Email again" : "Email to client"}</Button>}
      </div>
      {emailed && <p role="status" className={compact ? "order-2 w-full text-xs text-success-ink" : "text-xs text-success-ink"}>The email is on its way.</p>}
      <InlineError message={error} />
      {viewing && <DocumentViewer orderId={orderId} reference={reference} title={title} delivery={latest} action={<ApplyTemplate orderId={orderId} className="px-3 py-2 text-xs" onApplied={() => { setViewing(false); onChanged(); }} />} onClose={() => setViewing(false)} />}
    </div>
  );
}
