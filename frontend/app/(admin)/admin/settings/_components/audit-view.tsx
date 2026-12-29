"use client";

import { FloatingSearch } from "@/components/ui/floating-search";

import { useRef, useState, type FormEvent } from "react";
import { Eye, History } from "lucide-react";
import { Button, Card, EmptyState } from "@/components/ui/primitives";
import { ErrorCard, InlineError, LoadingCard } from "@/components/ui/states";
import { DataTable, inputClass } from "@/components/ui/data-table";
import { DashboardModal } from "@/components/ui/dashboard-modal";
import { operationsApi, type AuditEntry } from "@/lib/api/operations";
import { downloadFile } from "@/lib/api/production";
import { useResource } from "@/lib/api/use-resource";
import { errorMessage } from "@/lib/api/worker";
import { dateTime } from "@/lib/order-labels";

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

/** Dates are stored in UTC; show them in the reader's own time. */
const shown = (value: string) => /^\d{4}-\d\d-\d\dT\d\d:\d\d/.test(value) ? dateTime(value) : value;

export function AuditView() {
  const formRef = useRef<HTMLFormElement>(null);
  const [searchText, setSearchText] = useState("");
  const [opened, setOpened] = useState<AuditEntry | null>(null);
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
      <form ref={formRef} onSubmit={search} className="mb-5 flex flex-wrap items-end gap-3 text-sm text-navy">
        <input name="q" type="hidden" value={searchText} /><FloatingSearch value={searchText} onChange={setSearchText} label="Search audit logs" placeholder="Order, person or action" onSubmit={() => formRef.current?.requestSubmit()} />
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
          <DataTable headers={["Time", "Action", "Done by", ""]} minWidth={560}>
            {data.items.map((entry) => (
              <tr key={entry.id}>
                <td className="whitespace-nowrap">{dateTime(entry.created_at)}</td>
                <td className="font-semibold">{entry.label}</td>
                <td>{entry.actor}</td>
                <td className="text-right">
                  <button type="button" title="View details" aria-label={`View details: ${entry.label}, ${dateTime(entry.created_at)}`} onClick={() => setOpened(entry)}
                    className="inline-flex rounded-btn border border-line p-2 text-navy hover:bg-cream"><Eye className="size-4" aria-hidden /></button>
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
      {opened && <DashboardModal title={opened.label} onClose={() => setOpened(null)}>
        <dl className="grid gap-x-6 gap-y-3 text-sm text-navy sm:grid-cols-[180px_1fr]">
          {[{ label: "When", value: dateTime(opened.created_at) }, { label: "Done by", value: opened.actor }, ...(opened.about ? [opened.about] : []), ...opened.lines].map((line, index) => (
            <div key={index} className="contents"><dt className="text-muted">{line.label}</dt><dd className="mb-2 min-w-0 break-words whitespace-pre-wrap sm:mb-0">{shown(line.value)}</dd></div>
          ))}
        </dl>
      </DashboardModal>}
    </Card>
  );
}
