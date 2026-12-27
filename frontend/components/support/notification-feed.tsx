"use client";

import { useState } from "react";
import { Bell } from "lucide-react";
import { accountApi } from "@/lib/api/operations";
import { useResource } from "@/lib/api/use-resource";
import { Button, Card } from "@/components/ui/primitives";
import { ErrorCard, InlineError, LoadingCard } from "@/components/ui/states";
import { dateTime } from "@/lib/order-labels";
import { errorMessage } from "@/lib/api/worker";
import { NotificationDialog, type NotificationItem } from "./notification-dialog";

export function NotificationFeedPage() {
  const [selected, setSelected] = useState<NotificationItem | null>(null);
  const [page, setPage] = useState(0);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const { data, error, loading, reload } = useResource(() => accountApi.notifications(50, page * 50), [page]);
  if (loading && !data) return <LoadingCard rows={5} />;
  if (error || !data) return <ErrorCard error={error} onRetry={reload} />;
  async function act(work: () => Promise<unknown>) {
    setBusy(true); setFailure(null);
    try { await work(); reload(); }
    catch (cause) { setFailure(errorMessage(cause)); }
    finally { setBusy(false); }
  }
  return <div className="space-y-3">
    {selected && <NotificationDialog item={selected} onClose={() => setSelected(null)} />}
    <div className="flex items-center justify-between gap-3">
      <span className="text-sm text-muted">{data.unread} unread</span>
      <Button variant="secondary" disabled={busy || !data.unread} onClick={() => void act(accountApi.readAll)}>Mark all read</Button>
    </div>
    <InlineError message={failure} />
    <Card>
      {!data.items.length ? <div className="flex items-center justify-center gap-2 py-6 text-sm text-muted"><Bell className="size-4" />No notifications</div>
        : <ul className="divide-y divide-line-neutral">{data.items.map((item) => <li key={item.id} className="flex items-center gap-3 py-3 first:pt-0 last:pb-0">
          <span className={`size-2 shrink-0 rounded-full ${item.read ? "bg-line" : "bg-amber"}`} aria-label={item.read ? "Read" : "Unread"} />
          <button type="button" disabled={busy} className="min-w-0 flex-1 text-left" onClick={() => {
            setSelected(item);
            if (!item.read) void act(() => accountApi.read(item.id));
          }}>
            <span className={`block text-sm text-navy ${!item.read ? "font-semibold" : ""}`}>{item.title}</span>
            <span className="block text-xs text-muted">{item.body}</span>
            <time dateTime={item.created_at} className="mt-1 block text-[11px] text-muted">{dateTime(item.created_at)}</time>
          </button>
          {!item.read && <button type="button" disabled={busy} onClick={() => void act(() => accountApi.read(item.id))} className="text-xs font-semibold text-violet">Mark read</button>}
        </li>)}</ul>}
    </Card>
    {(page > 0 || data.has_more) && <div className="flex justify-between text-sm text-navy">
      <button type="button" disabled={!page || loading} onClick={() => setPage((value) => value - 1)}>Previous</button>
      <button type="button" disabled={!data.has_more || loading} onClick={() => setPage((value) => value + 1)}>Next</button>
    </div>}
  </div>;
}
