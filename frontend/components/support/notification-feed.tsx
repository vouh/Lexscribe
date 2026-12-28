"use client";

import { useState } from "react";
import { Bell, Trash2 } from "lucide-react";
import { useConfirm } from "@/components/ui/confirm-modal-provider";
import { DeleteSelection, toggleSelected } from "@/components/ui/delete-selection";
import { accountApi, type Audience } from "@/lib/api/operations";
import { useResource } from "@/lib/api/use-resource";
import { Button, Card } from "@/components/ui/primitives";
import { ErrorCard, InlineError, LoadingCard } from "@/components/ui/states";
import { dateTime } from "@/lib/order-labels";
import { errorMessage } from "@/lib/api/worker";
import { NotificationDialog, type NotificationItem } from "./notification-dialog";

export function NotificationFeedPage({ audience }: { audience: Audience }) {
  const confirm = useConfirm();
  const [checked, setChecked] = useState<string[]>([]);
  const [selected, setSelected] = useState<NotificationItem | null>(null);
  const [page, setPage] = useState(0);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const { data, error, loading, reload } = useResource(() => accountApi.notifications(audience, 50, page * 50), [audience, page]);
  if (loading && !data) return <LoadingCard rows={5} />;
  if (error || !data) return <ErrorCard error={error} onRetry={reload} />;
  async function act(work: () => Promise<unknown>) {
    setBusy(true); setFailure(null);
    try { await work(); reload(); }
    catch (cause) { setFailure(errorMessage(cause)); }
    finally { setBusy(false); }
  }
  async function remove(ids: string[]) {
    if (!await confirm({ title: "Delete notifications?", message: `Remove ${ids.length === 1 ? "this notification" : `${ids.length} selected notifications`} from your inbox?`, confirmLabel: "Delete", tone: "danger" })) return;
    await act(async () => {
      await accountApi.deleteNotifications(ids); setChecked([]); setSelected(null);
      if (ids.length >= data!.items.length && page > 0) setPage(value => value - 1);
    });
  }
  return <div className="space-y-3">
    {selected && <NotificationDialog item={selected} onClose={() => setSelected(null)} />}
    <div className="flex items-center justify-between gap-3">
      <span className="text-sm text-muted">{data.unread} unread</span>
      <Button variant="secondary" disabled={busy || !data.unread} onClick={() => void act(() => accountApi.readAll(audience))}>Mark all read</Button>
    </div>
    <InlineError message={failure} />
    <DeleteSelection ids={data.items.map(item => item.id)} selected={checked} onChange={setChecked} onDelete={ids => void remove(ids)} busy={busy} />
    <Card>
      {!data.items.length ? <div className="flex items-center justify-center gap-2 py-6 text-sm text-muted"><Bell className="size-4" />No notifications</div>
        : <ul className="divide-y divide-line-neutral">{data.items.map((item) => <li key={item.id} className="flex items-center gap-3 py-3 first:pt-0 last:pb-0">
          <input type="checkbox" aria-label={`Select ${item.title}`} checked={checked.includes(item.id)} disabled={busy} onChange={() => setChecked(value => toggleSelected(value, item.id))} />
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
          <button type="button" aria-label={`Delete ${item.title}`} disabled={busy} onClick={() => void remove([item.id])} className="rounded-btn p-2 text-muted hover:text-error"><Trash2 className="size-4" /></button>
        </li>)}</ul>}
    </Card>
    {(page > 0 || data.has_more) && <div className="flex justify-between text-sm text-navy">
      <button type="button" disabled={!page || loading} onClick={() => setPage((value) => value - 1)}>Previous</button>
      <button type="button" disabled={!data.has_more || loading} onClick={() => setPage((value) => value + 1)}>Next</button>
    </div>}
  </div>;
}
