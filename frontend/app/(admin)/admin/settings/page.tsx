"use client";

import { EmailNotificationSettings } from "@/components/support/notification-settings";
import { AccountStatusFilter, UserManagement } from "@/components/admin/user-management";
import { PageTabs } from "@/components/ui/page-tabs";
import { AuditView } from "./_components/audit-view";

const TABS = [
  { key: "users", label: "Users & Roles", View: UserManagement, Aside: AccountStatusFilter },
  { key: "audit", label: "Audit Logs", View: AuditView },
  { key: "emails", label: "Notification emails", View: EmailNotificationSettings },
];

export default function SettingsPage() {
  return <PageTabs label="Settings sections" tabs={TABS} />;
}
