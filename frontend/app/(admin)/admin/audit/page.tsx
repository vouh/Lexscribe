"use client";

import { useState, type FormEvent } from "react";
import { History } from "lucide-react";
import { Button, Card, EmptyState } from "@/components/ui/primitives";
import { ErrorCard, InlineError, LoadingCard } from "@/components/ui/states";
import { DataTable, inputClass } from "@/components/ui/data-table";
import { operationsApi } from "@/lib/api/operations";
import { downloadFile } from "@/lib/api/production";
import { useResource } from "@/lib/api/use-resource";
import { errorMessage } from "@/lib/api/worker";
import { dateTime, words } from "@/lib/order-labels";

const PAGE = 50;

/** Local calendar days to a UTC range; the end day is included. */
function filters(form: FormData): string {
  const query = new URLSearchParams();
  const q = String(form.get("q") ?? "").trim();
  const from = String(form.get("from") ?? "");
  const to = String(form.get("to") ?? "");
  if (q) query.set("q", q);
  if (from) query.set("since", new Date(`${from}T00:00`).toISOString());
  if (to) {
    const end = new Date(`${to}T00:00`);
    end.setDate(end.getDate() + 1);
    query.set("until", end.toISOString());
  }
  return query.toString();
}

export default function AuditPage() {
  const [query, setQuery] = useState("");
  const [offset, setOffset] = useState(0);
  const [failure, setFailure] = useState<string | null>(null);
  const { data, error, loading, reload } = useResource(() => operationsApi.audit(`${query}&limit=${PAGE}&offset=${offset}`), [query, offset]);

  function search(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setQuery(filters(new FormData(e.currentTarget)));
    setOffset(0);
  }

  return (
    <Card>
      <form onSubmit={search} className="mb-5 flex flex-wrap items-end gap-3 text-sm text-navy">
        <label className="min-w-56 flex-1">Search<input name="q" type="search" placeholder="Order reference, person or action" className={inputClass} /></label>
        <label>From<input name="from" type="date" className={inputClass} /></label>
        <label>To<input name="to" type="date" className={inputClass} /></label>
        <Button>Search</Button>
        <Button type="button" variant="secondary" onClick={() => { setFailure(null); void downloadFile(`/admin/audit.csv?${query}`, "lexscribe-audit.csv").catch((e) => setFailure(errorMessage(e))); }}>Export CSV</Button>
      </form>
      <InlineError message={failure} />
      {loading && !data ? <LoadingCard rows={6} /> : error || !data ? <ErrorCard error={error} onRetry={reload} /> : data.items.length === 0 ? (
        <EmptyState icon={History} title="No matching records" description="Change the search or dates." />
      ) : (
        <>
          <DataTable headers={["Time", "Action", "Person", "Record", "Details"]} minWidth={900}>
            {data.items.map((r) => (
              <tr key={r.id} className="align-top">
                <td className="whitespace-nowrap">{dateTime(r.created_at)}</td>
                <td className="font-semibold">{words(r.action)}</td>
                <td>{r.actor}</td>
                <td>{words(r.entity_type)}<span className="block font-mono text-xs text-muted">{r.entity_id.slice(0, 13)}</span></td>
                <td className="max-w-sm text-xs break-words text-muted">
                  {Object.entries(r.details ?? {}).map(([k, v]) => `${words(k)}: ${typeof v === "object" ? JSON.stringify(v) : v}`).join("; ") || "—"}
                </td>
              </tr>
            ))}
          </DataTable>
          <div className="mt-4 flex items-center justify-between text-sm text-muted">
            <span>{offset + 1}–{offset + data.items.length} of {data.total}</span>
            <span className="flex gap-3">
              <Button variant="secondary" disabled={!offset || loading} onClick={() => setOffset(Math.max(0, offset - PAGE))}>Newer</Button>
              <Button variant="secondary" disabled={offset + PAGE >= data.total || loading} onClick={() => setOffset(offset + PAGE)}>Older</Button>
            </span>
          </div>
        </>
      )}
    </Card>
  );
}
