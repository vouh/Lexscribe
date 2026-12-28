"use client";

import { useState } from "react";
import { ChevronDown, Eye } from "lucide-react";
import { DocumentViewer } from "@/components/documents/document-viewer";
import { DeliveryFiles } from "@/components/production/delivery-files";
import { Button, Card } from "@/components/ui/primitives";
import { InlineError } from "@/components/ui/states";
import { downloadDelivery, type Delivery, type Order } from "@/lib/api/production";
import { errorMessage } from "@/lib/api/worker";
import { dateOnly } from "@/lib/order-labels";

const NAMES = { pdf: "PDF", docx: "Word" };

/** The finished transcript, with any other files behind one click. */
export function TranscriptCard({ order }: { order: Order }) {
  const [open, setOpen] = useState(false);
  const versions = order.deliveries ?? [];
  const more = versions.length > 1 || versions.some((version) => version.attachments.length || version.redacted || version.volumes.length);
  return <Card>
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h2 className="font-display text-lg font-semibold text-navy">Your transcript</h2>
      <Button onClick={() => setOpen(true)}><Eye className="size-4" aria-hidden />Open and download</Button>
    </div>
    {more && <details className="group mt-5 border-t border-line-neutral text-sm text-navy">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-3 pt-4 font-semibold [&::-webkit-details-marker]:hidden">
        All files<ChevronDown className="size-4 text-muted transition-transform group-open:rotate-180" aria-hidden />
      </summary>
      <FileList order={order} />
    </details>}
    {open && <DocumentViewer orderId={order.id} reference={order.reference} title={order.matter_name || "Transcript"} delivery={versions[0]} onClose={() => setOpen(false)} />}
  </Card>;
}

function FileList({ order }: { order: Order }) {
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  async function download(version: Delivery, format: "pdf" | "docx", redacted: boolean, volume?: number) {
    setBusy(true); setFailure(null);
    try { await downloadDelivery(order.id, order.reference, version, format, redacted, volume); }
    catch (cause) { setFailure(errorMessage(cause)); }
    finally { setBusy(false); }
  }
  const links = (version: Delivery, volume?: number) => <span className="flex flex-wrap gap-4">
    {(version.redacted ? [false, true] : [false]).flatMap((redacted) => version.formats.map((format) => {
      const name = `${redacted ? "Redacted " : ""}${NAMES[format]}`;
      return <button key={name} type="button" disabled={busy} aria-label={`Download ${name}, version ${version.version}${volume ? `, volume ${volume}` : ""}`}
        className="font-semibold text-violet hover:underline disabled:opacity-50" onClick={() => void download(version, format, redacted, volume)}>{name}</button>;
    }))}
  </span>;
  return <div className="pt-3">
    <InlineError message={failure} />
    <ul className="divide-y divide-line-neutral">
      {order.deliveries?.map((version, index) => <li key={version.id} className="space-y-2 py-3 first:pt-0">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <span><strong>Version {version.version}</strong>{index === 0 && order.deliveries!.length > 1 && " (latest)"}<span className="block text-xs text-muted">{dateOnly(version.created_at)}</span></span>
          {links(version)}
        </div>
        <DeliveryFiles orderId={order.id} deliveryId={version.id} files={version.attachments} />
        {version.volumes.length > 0 && <ul className="space-y-2 border-l-2 border-line pl-4">{version.volumes.map((volume) => <li key={volume.number} className="flex flex-wrap justify-between gap-3">
          <span>Volume {volume.number} · {volume.first_page === volume.last_page ? `page ${volume.first_page}` : `pages ${volume.first_page}–${volume.last_page}`}</span>{links(version, volume.number)}
        </li>)}</ul>}
      </li>)}
    </ul>
  </div>;
}
