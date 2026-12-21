"use client";

import { useState } from "react";
import { BookOpen, Search } from "lucide-react";
import { EmptyState } from "@/components/ui/primitives";
import { ErrorState, LoadingRows } from "@/components/ui/states";
import { workerApi } from "@/lib/api/worker";
import { useResource } from "@/lib/api/use-resource";

/** Matter glossary for one assignment. In the editor, clicking a term inserts it at the cursor. */
export function TermList({ assignmentId, onPick }: { assignmentId: string; onPick?: (term: string) => void }) {
  const { data, error, loading, reload } = useResource(() => workerApi.glossary(assignmentId), [assignmentId]);
  const [q, setQ] = useState("");

  if (loading && !data) return <LoadingRows rows={3} />;
  if (error) return <ErrorState error={error} onRetry={reload} />;
  if (!data?.length) {
    return (
      <EmptyState
        icon={BookOpen}
        title="No glossary terms for this matter"
        description="Confirmed spellings of names, places and exhibits are added by the operations team."
      />
    );
  }

  const needle = q.trim().toLowerCase();
  const rows = needle
    ? data.filter((t) => `${t.term} ${t.expansion ?? ""} ${t.category ?? ""}`.toLowerCase().includes(needle))
    : data;

  return (
    <>
      <label className="mb-2 flex items-center gap-2 rounded-btn border border-line bg-surface px-2.5 py-1.5 text-sm">
        <Search className="size-4 text-muted" />
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search terms"
          className="w-full bg-transparent outline-none"
        />
      </label>
      {rows.length === 0 ? (
        <p className="py-6 text-center text-sm text-muted">No terms match “{q}”.</p>
      ) : (
        <ul className="divide-y divide-line-neutral">
          {rows.map((t) => (
            <li key={t.id} className="flex items-start justify-between gap-3 py-1.5 text-sm">
              <div>
                {onPick ? (
                  <button
                    type="button"
                    onClick={() => onPick(t.term)}
                    className="font-semibold text-violet hover:underline"
                    title="Insert into the transcript"
                  >
                    {t.term}
                  </button>
                ) : (
                  <span className="font-semibold text-navy">{t.term}</span>
                )}
                {t.expansion && <p className="text-navy-soft">{t.expansion}</p>}
              </div>
              {t.category && <span className="text-xs capitalize text-muted">{t.category}</span>}
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
