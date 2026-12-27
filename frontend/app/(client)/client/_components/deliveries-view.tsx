"use client";

import { FileText } from "lucide-react";
import { Card, EmptyState } from "@/components/ui/primitives";
import { ErrorCard, LoadingCard } from "@/components/ui/states";
import { api } from "@/lib/api/client";
import { useResource } from "@/lib/api/use-resource";
import { formatMs } from "@/features/editor/time";
import Link from "next/link";

type Delivery = {
  id: string;
  reference: string;
  matter_name: string | null;
  delivered_at: string | null;
  transcript: { start_ms: number; speaker: string | null; text: string }[];
};

export function DeliveriesView() {
  const { data, error, loading, reload } = useResource(() => api<Delivery[]>("/client/deliveries"));
  if (loading && !data) return <LoadingCard rows={4} />;
  if (error || !data) return <ErrorCard error={error} onRetry={reload} />;

  return (
    <div className="w-full space-y-5">
      <header>
        <h1 className="font-display text-2xl font-semibold text-navy">Delivered transcripts</h1>
        <p className="mt-1 text-sm text-muted">Final transcripts approved by our team.</p>
        <div className="mt-3 flex gap-4 text-sm font-semibold text-violet">
          <Link href="/client/new-order">New order</Link><Link href="/client/orders">Track orders and downloads</Link>
        </div>
      </header>
      {data.length === 0 ? (
        <Card>
          <EmptyState icon={FileText} title="No transcripts delivered yet" description="Completed transcripts will appear here." />
        </Card>
      ) : (
        <div className="space-y-4">
          {data.map((delivery) => (
            <details key={delivery.id} className="rounded-card border border-line bg-surface shadow-card">
              <summary className="flex cursor-pointer list-none flex-wrap items-center justify-between gap-3 px-5 py-4">
                <span>
                  <span className="block font-mono text-xs text-muted">{delivery.reference}</span>
                  <span className="mt-1 block font-display text-lg font-semibold text-navy">
                    {delivery.matter_name || "Delivered transcript"}
                  </span>
                </span>
                <span className="text-xs text-muted">
                  {delivery.delivered_at ? `Delivered ${new Intl.DateTimeFormat("en", { dateStyle: "medium" }).format(new Date(delivery.delivered_at))}` : "Delivered"}
                </span>
              </summary>
              <div className="border-t border-line-neutral px-5 py-3">
                <Link href={`/client/orders/${delivery.id}`} className="mb-3 inline-block text-sm font-semibold text-violet">
                  Download approved files or request a revision
                </Link>
                {delivery.transcript.length ? (
                  <ol className="divide-y divide-line-neutral">
                    {delivery.transcript.map((segment, index) => (
                      <li key={`${delivery.id}-${index}`} className="flex gap-4 py-2.5 text-sm">
                        <span className="shrink-0 font-mono text-xs text-muted">{formatMs(segment.start_ms)}</span>
                        <p className="text-navy">
                          {segment.speaker && <strong className="mr-2">{segment.speaker}</strong>}
                          {segment.text}
                        </p>
                      </li>
                    ))}
                  </ol>
                ) : (
                  <p className="text-sm text-muted">No transcript text is available.</p>
                )}
              </div>
            </details>
          ))}
        </div>
      )}
    </div>
  );
}
