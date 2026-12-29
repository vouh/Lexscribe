"use client";

import { FileText } from "lucide-react";
import { LocalDocument } from "@/components/documents/document-viewer";
import { DashboardModal } from "@/components/ui/dashboard-modal";
import { Card } from "@/components/ui/primitives";
import { ErrorCard, LoadingCard } from "@/components/ui/states";
import { opensOnPage, resourcesApi, type ResourceNote } from "@/lib/api/resources";
import { useResource } from "@/lib/api/use-resource";

/** Template resources, gathered into the cards the admin gave them. Every link opens its document. */
export function TranscriptTemplates({ notes, onOpen }: { notes: ResourceNote[]; onOpen: (note: ResourceNote) => void }) {
  const cards = new Map<string, { about: string; notes: ResourceNote[] }>();
  for (const note of notes) {
    const [name, ...about] = note.body.split("\n");
    const card = cards.get(name) ?? { about: "", notes: [] };
    cards.set(name, { about: card.about || about.join(" "), notes: [...card.notes, note] });
  }
  return <section className="space-y-3">
    <h2 className="font-display text-lg font-semibold text-navy">Transcript templates</h2>
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
      {[...cards].map(([name, card]) => <Card key={name} className="p-4">
        <h3 className="flex items-center gap-2 text-sm font-semibold text-navy"><FileText className="size-4 shrink-0 text-muted" aria-hidden />{name}</h3>
        {card.about && <p className="mt-0.5 text-xs text-muted">{card.about}</p>}
        <ul className="mt-3 divide-y divide-line-neutral border-t border-line-neutral text-sm">
          {card.notes.map((note) => <li key={note.id}>
            {opensOnPage(note) ? <button type="button" onClick={() => onOpen(note)} className="w-full py-2 text-left font-semibold text-violet hover:underline">{note.title}</button>
              : note.link_url ? <a href={note.link_url} target="_blank" rel="noopener noreferrer" className="block py-2 font-semibold text-violet hover:underline">{note.title}</a>
              : <p className="py-2 text-navy">{note.title}</p>}
          </li>)}
        </ul>
      </Card>)}
    </div>
  </section>;
}

export function ResourceDocument({ audience, note, onClose }: { audience: "client" | "worker" | "admin"; note: ResourceNote; onClose: () => void }) {
  const { data, error, reload } = useResource(() => resourcesApi.open(audience, note), [audience, note.id]);
  return <DashboardModal title={note.title} onClose={onClose}>
    {data ? <LocalDocument file={data} tall /> : error ? <ErrorCard error={error} onRetry={reload} /> : <LoadingCard rows={6} />}
  </DashboardModal>;
}
