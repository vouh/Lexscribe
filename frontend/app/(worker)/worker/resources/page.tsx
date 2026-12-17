"use client";

import Link from "next/link";
import { BookOpen, ExternalLink, LifeBuoy } from "lucide-react";
import { Card, PageHeader, EmptyState, Badge } from "@/components/ui/primitives";
import { workerApi } from "@/lib/api/worker";
import { useResource } from "@/lib/api/use-resource";
import { ErrorCard, LoadingCard } from "@/components/ui/states";

type ResourceNote = {
  id: string;
  title: string;
  body: string;
  category: string;
  link_url: string | null;
  sort_order: number;
  is_published: boolean;
};

export default function WorkerResourcesPage() {
  const { data, error, loading, reload } = useResource(() => workerApi.resources());

  return (
    <>
      <PageHeader
        eyebrow="Worker Dashboard"
        title="Resources"
        description="Guides, notes and links from operations — including escalation and formatting rules."
      />

      {loading && !data ? (
        <LoadingCard rows={4} />
      ) : error || !data ? (
        <ErrorCard error={error} onRetry={reload} />
      ) : data.length === 0 ? (
        <EmptyState
          icon={BookOpen}
          title="No resources yet"
          description="When admins publish notes, they will appear here."
        />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {data.map((note: ResourceNote) => {
            const inner = (
              <>
                <div className="flex items-start justify-between gap-2">
                  <span className="inline-flex size-9 items-center justify-center rounded-btn bg-cream text-amber">
                    {note.category === "escalation" ? (
                      <LifeBuoy className="size-4" strokeWidth={1.8} aria-hidden />
                    ) : (
                      <BookOpen className="size-4" strokeWidth={1.8} aria-hidden />
                    )}
                  </span>
                  <Badge tone="neutral">{note.category}</Badge>
                </div>
                <h2 className="mt-3 text-sm font-semibold text-navy">{note.title}</h2>
                <p className="mt-2 flex-1 text-xs leading-relaxed text-navy-soft whitespace-pre-wrap">
                  {note.body}
                </p>
                {note.link_url ? (
                  <span className="mt-3 inline-flex items-center gap-1 text-xs font-semibold text-violet">
                    Open related page
                    <ExternalLink className="size-3" aria-hidden />
                  </span>
                ) : null}
              </>
            );

            return note.link_url ? (
              <Link
                key={note.id}
                href={note.link_url}
                className="flex h-full flex-col rounded-tile border border-line bg-surface px-4 py-4 transition-colors hover:bg-cream"
              >
                {inner}
              </Link>
            ) : (
              <Card key={note.id} className="flex h-full flex-col">
                {inner}
              </Card>
            );
          })}
        </div>
      )}
    </>
  );
}
