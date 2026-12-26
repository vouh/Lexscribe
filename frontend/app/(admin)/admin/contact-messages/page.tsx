"use client";

import { useState } from "react";
import { api } from "@/lib/api/client";
import { useResource } from "@/lib/api/use-resource";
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

  return (
    <div className="space-y-4">
      <Card>
        <CardTitle action={<Button onClick={messages.reload}>Refresh</Button>}>Contact Messages</CardTitle>
        <p className="text-sm text-muted">Enquiries sent through the public Contact Us page.</p>
      </Card>
      <InlineError message={error} />
      {messages.loading ? (
        <LoadingCard />
      ) : messages.error ? (
        <ErrorCard error={messages.error} onRetry={messages.reload} />
      ) : messages.data?.items.length === 0 ? (
        <Card><p className="text-sm text-muted">No contact messages yet.</p></Card>
      ) : (
        messages.data?.items.map((message) => (
          <Card key={message.id}>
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
            <Button onClick={() => update(message)} disabled={busy !== null}>
              {message.status === "new" ? "Mark as resolved" : "Mark as new"}
            </Button>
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
