"use client";

import { useState } from "react";
import { api } from "@/lib/api/client";
import { useResource } from "@/lib/api/use-resource";
import { errorMessage } from "@/lib/api/worker";
import { Button, Card } from "@/components/ui/primitives";
import { ErrorCard, LoadingCard } from "@/components/ui/states";

type Review = {
  assignment_id: string; reference: string; matter_name: string; source_current: boolean;
  index_empty: boolean; tag_count: number;
  entries: { segment_id: string; tag_type: string; page?: number; line?: number; value: string | null }[];
  request: { id: string; status: string; review_notes: string | null; redacted_text: string | null };
};
export default function RedactionsPage() {
  const { data, error, loading, reload } = useResource(() => api<Review[]>("/admin/redactions"));
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  async function decide(id: string, approve: boolean, notes: string) {
    setBusy(true); setMessage("");
    try {
      await api(`/admin/redactions/${id}/decide`, { method: "POST", body: JSON.stringify({ approve, notes }) });
      reload();
    } catch (e) { setMessage(errorMessage(e)); } finally { setBusy(false); }
  }
  if (loading && !data) return <LoadingCard rows={3} />;
  if (error) return <ErrorCard error={error} onRetry={reload} />;
  return <div className="space-y-4">
    <h1 className="font-display text-2xl text-navy">Redaction approvals</h1>
    <p className="text-sm text-muted">Record the filing party’s instructions before approving a derived copy.</p>
    {message && <p role="alert" className="text-error">{message}</p>}
    {!data?.length && <Card>No redaction reviews requested.</Card>}
    {data?.map(row => <Card key={row.request.id}>
      <p className="text-xs text-muted">{row.reference} · {row.request.status.replaceAll("_", " ")}</p>
      <h2 className="font-semibold text-navy">{row.matter_name}</h2>
      {!row.source_current && <p className="text-sm text-error">The source changed. Request a fresh review from the editor.</p>}
      <p className="my-2 text-sm text-muted">{row.index_empty ? "Sensitive-data index confirmed empty." : `${row.tag_count} sensitive spans`}</p>
      <ul className="space-y-1 text-sm text-navy">{row.entries.map((entry, i) => <li key={i}>
        {entry.tag_type} · page {entry.page ?? "?"}, line {entry.line ?? "?"} · {entry.value ?? "No selected span"}
      </li>)}</ul>
      {["pending_approval", "pending_review"].includes(row.request.status) && <form className="mt-3 flex flex-wrap gap-2" onSubmit={e => {
        e.preventDefault(); const form = new FormData(e.currentTarget);
        const action = (e.nativeEvent as SubmitEvent).submitter?.getAttribute("value");
        void decide(row.assignment_id, action === "approve", String(form.get("notes")));
      }}>
        <input name="notes" required minLength={5} aria-label="Authorized redaction decision" placeholder="Authorized party and decision notes" className="min-w-64 flex-1 rounded-btn border border-line bg-surface p-2 text-sm" />
        <Button value="approve" disabled={busy || !row.source_current}>Approve copy</Button>
        <Button value="reject" variant="secondary" disabled={busy}>Return for changes</Button>
      </form>}
      {row.request.review_notes && <p className="mt-2 text-sm text-muted">{row.request.review_notes}</p>}
      {row.request.redacted_text && <details className="mt-3 text-sm text-navy"><summary className="cursor-pointer">Approved redacted text</summary>
        <pre className="mt-2 max-h-96 overflow-auto whitespace-pre-wrap">{row.request.redacted_text}</pre></details>}
    </Card>)}
  </div>;
}
