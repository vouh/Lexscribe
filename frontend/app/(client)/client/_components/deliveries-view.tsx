"use client";

import { useState } from "react";
import { Download, Eye, FileText } from "lucide-react";
import { Button, Card, EmptyState } from "@/components/ui/primitives";
import { ErrorCard, InlineError, LoadingCard } from "@/components/ui/states";
import { api } from "@/lib/api/client";
import { DeliveryFiles } from "@/components/production/delivery-files";
import { DocumentViewer } from "@/components/documents/document-viewer";
import { useResource } from "@/lib/api/use-resource";
import { downloadDelivery, type Attachment, type Delivery as DeliveredVersion } from "@/lib/api/production";

type Delivery = {
  id: string;
  reference: string;
  matter_name: string | null;
  delivered_at: string | null;
  version_id: string;
  version: number;
  attachments: Attachment[];
  formats: ("pdf" | "docx")[];
};

const actionClass = "inline-flex items-center justify-center gap-1.5 rounded-btn px-3 py-2 text-xs font-semibold disabled:opacity-50";

export function DeliveriesView() {
  const { data, error, loading, reload } = useResource(() => api<Delivery[]>("/client/deliveries"));
  const [selected, setSelected] = useState<Delivery | null>(null);
  const [downloading, setDownloading] = useState<string | null>(null);
  const [downloadError, setDownloadError] = useState<string | null>(null);

  async function download(delivery: Delivery) {
    setDownloading(delivery.id);
    setDownloadError(null);
    try {
      await downloadDelivery(delivery.id, delivery.reference, { id: delivery.version_id, version: delivery.version }, delivery.formats[0] ?? "pdf");
    } catch (cause) {
      setDownloadError(cause instanceof Error ? cause.message : "Could not download the transcript. Try again.");
    } finally {
      setDownloading(null);
    }
  }

  if (loading && !data) return <LoadingCard rows={4} />;
  if (error || !data) return <ErrorCard error={error} onRetry={reload} />;

  return (
    <div className="space-y-3">
      <InlineError message={downloadError} />
      <Card>
        {data.length === 0 ? (
          <EmptyState icon={FileText} title="No finalised transcripts yet" description="" />
        ) : (
          <ul className="divide-y divide-line-neutral">
            {data.map((delivery) => (
              <li key={delivery.id} className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0">
                <div className="min-w-0 flex-1">
                  <p className="break-words text-sm font-semibold text-navy">{delivery.matter_name || delivery.reference}</p>
                  <p className="mt-1 text-xs text-muted">
                    {delivery.delivered_at ? new Intl.DateTimeFormat("en", { dateStyle: "medium" }).format(new Date(delivery.delivered_at)) : "Date unavailable"}
                  </p>
                  {delivery.attachments.length > 0 && <div className="mt-2"><DeliveryFiles orderId={delivery.id} deliveryId={delivery.version_id} files={delivery.attachments} /></div>}
                </div>
                <div className="flex items-center gap-2">
                  <button type="button" onClick={() => setSelected(delivery)}
                    aria-label={`View ${delivery.matter_name || delivery.reference}`}
                    className={`${actionClass} border border-line text-navy hover:bg-cream`}>
                    <Eye className="size-3.5" aria-hidden />View
                  </button>
                  <button type="button" disabled={downloading !== null} onClick={() => void download(delivery)}
                    aria-label={`Download ${delivery.matter_name || delivery.reference} as ${delivery.formats[0] === "docx" ? "Word" : "PDF"}`}
                    className={`${actionClass} bg-amber text-on-accent hover:bg-amber-hover`}>
                    <Download className="size-3.5" aria-hidden />{downloading === delivery.id ? "Downloading..." : "Download"}
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>
      {selected && <DocumentViewer orderId={selected.id} reference={selected.reference} title={selected.matter_name || selected.reference}
        delivery={{ id: selected.version_id, version: selected.version, formats: selected.formats }} onClose={() => setSelected(null)} />}
    </div>
  );
}

/** Preview and Download buttons for the order page. */
export function TranscriptActions({ orderId, reference, title, latest }: { orderId: string; reference: string; title: string; latest: DeliveredVersion }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button onClick={() => setOpen(true)}><Eye className="size-4" aria-hidden />Open and download</Button>
      {open && <DocumentViewer orderId={orderId} reference={reference} title={title} delivery={latest} onClose={() => setOpen(false)} />}
    </>
  );
}
