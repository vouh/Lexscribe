"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { Bell } from "lucide-react";
import { NotificationDialog, type NotificationItem } from "@/components/support/notification-dialog";
import { CountBadge } from "@/components/ui/count-badge";
import { accountApi, type Audience, type NotificationFeed } from "@/lib/api/operations";
import { dateTime } from "@/lib/order-labels";
import { cn } from "@/lib/utils";

const POLL_MS = 15_000;

export function NotificationBell() {
  // The dashboard being viewed, not the person's role: an admin can also open the worker dashboard.
  const section = usePathname().split("/")[1];
  const audience: Audience = section === "admin" || section === "client" ? section : "worker";
  return <AudienceBell key={audience} audience={audience} />;
}

function AudienceBell({ audience }: { audience: Audience }) {
  const [selected, setSelected] = useState<NotificationItem | null>(null);
  const [feed, setFeed] = useState<NotificationFeed | null>(null);
  const [failed, setFailed] = useState(false);
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  const load = useCallback(() => accountApi.notifications(audience).then((f) => { setFeed(f); setFailed(false); }, () => setFailed(true)), [audience]);

  useEffect(() => {
    void load();
    const id = setInterval(() => { if (document.visibilityState === "visible") void load(); }, POLL_MS);
    return () => clearInterval(id);
  }, [load]);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent | KeyboardEvent) => {
      if (e instanceof KeyboardEvent ? e.key === "Escape" : !ref.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", close);
    return () => { document.removeEventListener("mousedown", close); document.removeEventListener("keydown", close); };
  }, [open]);

  const unread = feed?.unread ?? 0;
  async function openItem(item: NotificationItem) {
    setOpen(false);
    setSelected(item);
    if (!item.read) await accountApi.read(item.id).catch(() => {});
    void load();
  }

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        aria-label={unread ? `Notifications, ${unread} unread` : "Notifications"}
        aria-expanded={open}
        onClick={() => { setOpen((o) => !o); if (!open) void load(); }}
        className="relative grid size-10 shrink-0 place-items-center rounded-pill border border-line/60 bg-surface text-navy shadow-sm transition-colors hover:bg-cream"
      >
        <Bell className="size-4" />
        <CountBadge count={unread} className="absolute -top-1 -right-1" />
      </button>
      {open && (
        <div className="fixed inset-x-4 top-20 z-30 rounded-card border border-line bg-surface shadow-pop sm:absolute sm:inset-x-auto sm:top-auto sm:right-0 sm:mt-2 sm:w-96">
          <div className="flex items-center justify-between border-b border-line-neutral px-4 py-3">
            <h2 className="text-sm font-semibold text-navy">Notifications</h2>
            {unread > 0 && (
              <button type="button" className="text-xs font-semibold text-violet" onClick={() => void accountApi.readAll(audience).then(load, () => setFailed(true))}>
                Mark all as read
              </button>
            )}
          </div>
          <ul className="max-h-96 overflow-y-auto">
            {feed?.items.map((item) => (
              <li key={item.id} className="border-b border-line-neutral last:border-0">
                <button type="button" onClick={() => void openItem(item)} className={cn("block w-full px-4 py-3 text-left hover:bg-cream", !item.read && "bg-info-tint")}>
                  <span className={cn("block text-sm text-navy", !item.read && "font-semibold")}>{item.title}</span>
                  <span className="block text-xs text-muted">{item.body}</span>
                  <span className="mt-1 block text-[11px] text-muted">{dateTime(item.created_at)}</span>
                </button>
              </li>
            ))}
          </ul>
          {!feed?.items.length && (
            <p className="px-4 py-8 text-center text-sm text-muted">{failed ? "Couldn't load notifications." : feed ? "You're all caught up." : "Loading…"}</p>
          )}
        </div>
      )}
      {selected && <NotificationDialog item={selected} onClose={() => setSelected(null)} />}
    </div>
  );
}
