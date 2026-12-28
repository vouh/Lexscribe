"use client";

import Link from "next/link";
import { useState } from "react";
import { BookOpen, ChevronDown, Download, ExternalLink } from "lucide-react";
import { Badge, Button, Card, EmptyState } from "@/components/ui/primitives";
import { ErrorCard, InlineError, LoadingCard } from "@/components/ui/states";
import { resourcesApi } from "@/lib/api/resources";
import { useResource } from "@/lib/api/use-resource";
import { errorMessage } from "@/lib/api/worker";

/** One colour per category, so cards of a kind are easy to spot. */
const COLOURS = [
  "!border-violet/40 !bg-info-tint", "!border-amber/50 !bg-warning-tint",
  "!border-green/40 !bg-success-tint", "!border-coral/40 !bg-error-tint",
];

export function ResourceLibrary({ audience }: { audience: "client" | "worker" }) {
  const { data, error, loading, reload } = useResource(() => resourcesApi.list(audience), [audience]);
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("");
  const [failure, setFailure] = useState<string | null>(null);
  const [downloading, setDownloading] = useState<string | null>(null);
  if (loading && !data) return <LoadingCard rows={4} />;
  if (error || !data) return <ErrorCard error={error} onRetry={reload} />;
  const matches = data.filter(note => (!category || note.category === category)
    && `${note.title} ${note.body} ${note.category}`.toLowerCase().includes(search.toLowerCase()));
  const categories = [...new Set(data.map(n => n.category))].sort();
  return <div className="space-y-5">
    <div className="flex flex-wrap gap-3">
      <input aria-label="Search resources" placeholder="Search resources…" value={search} onChange={e => setSearch(e.target.value)}
        className="min-w-48 flex-1 rounded-btn border border-line bg-surface px-3 py-2 text-sm text-navy" />
      <select aria-label="Resource category" value={category} onChange={e => setCategory(e.target.value)}
        className="rounded-btn border border-line bg-surface px-3 py-2 text-sm text-navy">
        <option value="">All categories</option>{categories.map(c => <option key={c}>{c}</option>)}
      </select>
    </div>
    <InlineError message={failure} />
    {!matches.length ? <Card><EmptyState icon={BookOpen} title={data.length ? "No matching resources" : "No resources yet"}
      description={audience === "client" ? "" : data.length ? "Try a different search or category." : "Resources published by our team will appear here."} /></Card>
      : <div className="grid items-start gap-3 sm:grid-cols-2 xl:grid-cols-3">{matches.map(note => <Card key={note.id} className={`!p-0 ${COLOURS[categories.indexOf(note.category) % COLOURS.length]}`}>
        <details className="group">
          <summary className="flex cursor-pointer list-none items-center gap-3 rounded-card p-4 text-navy outline-none focus-visible:ring-2 focus-visible:ring-violet [&::-webkit-details-marker]:hidden">
            <BookOpen className="size-4 shrink-0 text-muted" aria-hidden />
            <span className="min-w-0 flex-1"><span className="mb-1 block"><Badge tone="neutral">{note.category}</Badge></span>
              <span className="block text-sm font-semibold">{note.title}</span></span>
            <ChevronDown className="size-4 shrink-0 text-muted transition-transform group-open:rotate-180" aria-hidden />
          </summary>
          <div className="border-t border-line px-4 pb-4 pt-3">
        <p className="whitespace-pre-wrap break-words text-sm leading-relaxed text-navy-soft">{note.body}</p>
        <div className="mt-4 flex flex-wrap items-center gap-3">
          {note.attachment_name && <Button variant="secondary" disabled={downloading === note.id} onClick={async () => {
            setFailure(null); setDownloading(note.id);
            try { await resourcesApi.download(audience, note.id); } catch (e) { setFailure(errorMessage(e)); } finally { setDownloading(null); }
          }}><Download className="size-4" />{downloading === note.id ? "Opening…" : "Download file"}</Button>}
          {note.link_url && <Link href={note.link_url} className="inline-flex items-center gap-1 text-sm font-semibold text-violet"
            {...(note.link_url.startsWith("http") ? { target: "_blank", rel: "noopener noreferrer" } : {})}>Related link<ExternalLink className="size-3" /></Link>}
        </div>
        {note.attachment_name && <p className="mt-2 break-words text-xs text-muted">{note.attachment_name}</p>}
          </div>
        </details>
      </Card>)}</div>}
  </div>;
}
