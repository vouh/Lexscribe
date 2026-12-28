import type { Metadata } from "next";
import { NotificationFeedPage } from "@/components/support/notification-feed";

export const metadata: Metadata = { title: "Notifications" };
export default function NotificationsPage() { return <NotificationFeedPage audience="worker" />; }
