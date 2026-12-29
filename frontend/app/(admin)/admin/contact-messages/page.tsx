"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Trash2 } from "lucide-react";
import { useConfirm } from "@/components/ui/confirm-modal-provider";
import { DeleteSelection, toggleSelected } from "@/components/ui/delete-selection";
import { api } from "@/lib/api/client";
import { useResource } from "@/lib/api/use-resource";
import { useCan } from "@/lib/auth/access";
import { Badge, Button, Card, CardTitle } from "@/components/ui/primitives";
import { ErrorCard, InlineError, LoadingCard } from "@/components/ui/states";

type ContactMessage = {
  id: string;
  name: string;
  email: string;
  firm: string;
  topic: string;
  message: string;
  status: "new" | "resolved";
  created_at: string;
};

const limit = 50;

export default function ContactMessagesPage() {
  const confirm = useConfirm();
  const router = useRouter();
  const can = useCan();
  const [checked, setChecked] = useState<string[]>([]);
  const [offset, setOffset] = useState(0);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const messages = useResource(
    () => api<{ total: number; items: ContactMessage[] }>(`/admin/contact-messages?offset=${offset}&limit=${limit}`),
    [offset],
  );

  async function update(message: ContactMessage) {
    setBusy(message.id);
    setError(null);
    try {
      await api(`/admin/contact-messages/${message.id}`, {
        method: "PATCH",
        body: JSON.stringify({ status: message.status === "new" ? "resolved" : "new" }),
      });
      messages.reload();
    } catch {
      setError("Could not update this message. Please try again.");
    } finally {
      setBusy(null);
    }
  }
  async function remove(ids: string[]) {
    if (!await confirm({ title: "Delete enquiries?", message: `Permanently delete ${ids.length} selected ${ids.length === 1 ? "enquiry" : "enquiries"}?`, confirmLabel: "Delete", tone: "danger" })) return;
    setBusy("delete"); setError(null);
    try {
      await api("/admin/contact-messages/delete", { method: "POST", body: JSON.stringify({ ids }) });
      setChecked([]);
      if (ids.length >= (messages.data?.items.length ?? 0) && offset > 0) setOffset(value => Math.max(0, value - limit));
      messages.reload();
    } catch { setError("Could not delete these enquiries. Please try again."); }
    finally { setBusy(null); }
  }

  return (
    <div className="space-y-4">
      <InlineError message={error} />
      {can("enquiries.delete") && <DeleteSelection ids={messages.data?.items.map(message => message.id) ?? []} selected={checked} onChange={setChecked} onDelete={ids => void remove(ids)} busy={busy !== null} />}
      {messages.loading ? (
        <LoadingCard />
      ) : messages.error ? (
        <ErrorCard error={messages.error} onRetry={messages.reload} />
      ) : messages.data?.items.length === 0 ? (
        <Card><p className="text-sm text-muted">No enquiries yet.</p></Card>
      ) : (
        messages.data?.items.map((message) => (
          <Card key={message.id}>
            {can("enquiries.delete") && <label className="mb-2 flex items-center gap-2 text-xs text-muted"><input type="checkbox" aria-label={`Select enquiry from ${message.name}`} checked={checked.includes(message.id)} disabled={busy !== null} onChange={() => setChecked(value => toggleSelected(value, message.id))} />Select</label>}
            <CardTitle action={<Badge tone={message.status === "new" ? "warning" : "success"}>{message.status === "new" ? "New" : "Resolved"}</Badge>}>
              {message.topic}
            </CardTitle>
            <p className="text-sm font-semibold text-navy">
              {message.name}{message.firm ? ` · ${message.firm}` : ""}
            </p>
            <p className="mt-1 text-sm text-muted">
              <a className="underline" href={`mailto:${encodeURIComponent(message.email)}`}>{message.email}</a>
              {" · "}
              {new Date(message.created_at).toLocaleString()}
            </p>
            <p className="my-4 text-sm whitespace-pre-wrap break-words text-navy-soft">{message.message}</p>
            {can("leads.edit") && <Button variant="secondary" disabled={busy!==null} onClick={async()=>{setBusy(message.id);try{const lead=await api<{id:string}>(`/admin/leads/from-enquiry/${message.id}`,{method:"POST"});router.push(`/admin/leads?ids=${lead.id}`);}catch{setError("Could not create lead");setBusy(null);}}}>Create lead</Button>}
            {can("enquiries.edit") && <Button onClick={() => update(message)} disabled={busy !== null}>
              {message.status === "new" ? "Mark as resolved" : "Mark as new"}
            </Button>}
            {can("enquiries.delete") && <Button variant="ghost" disabled={busy !== null} onClick={() => void remove([message.id])}><Trash2 className="size-4" />Delete</Button>}
          </Card>
        ))
      )}
      {messages.data && messages.data.total > limit && (
        <div className="flex items-center gap-3">
          <Button disabled={offset === 0 || messages.loading} onClick={() => setOffset(Math.max(0, offset - limit))}>Previous</Button>
          <span className="text-sm text-muted">
            {offset + 1}–{Math.min(offset + limit, messages.data.total)} of {messages.data.total}
          </span>
          <Button disabled={offset + limit >= messages.data.total || messages.loading} onClick={() => setOffset(offset + limit)}>Next</Button>
        </div>
      )}
    </div>
  );
}
