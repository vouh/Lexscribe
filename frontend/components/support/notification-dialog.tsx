"use client";

import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/primitives";
import { Modal } from "@/components/ui/modal";
import type { NotificationFeed } from "@/lib/api/operations";
import { dateTime } from "@/lib/order-labels";

export type NotificationItem = NotificationFeed["items"][number];

/** Some notifications link to public pages such as /login, for use in emails. Those are not offered here. */
const inDashboard = (href: string | null): href is string => /^\/(admin|client|worker)(\/|\?|$)/.test(href ?? "");

export function NotificationDialog({ item, onClose }: { item: NotificationItem; onClose: () => void }) {
  const router = useRouter();
  const { href } = item;
  return (
    <Modal title={item.title} subtitle={dateTime(item.created_at)} onClose={onClose}>
      <p className="text-sm break-words whitespace-pre-line">{item.body}</p>
      <div className="mt-6 flex justify-end gap-2">
        <Button variant="secondary" onClick={onClose}>Close</Button>
        {inDashboard(href) && <Button onClick={() => { onClose(); router.push(href); }}>Open</Button>}
      </div>
    </Modal>
  );
}
