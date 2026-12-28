"use client";

import { EmailNotificationSettings } from "@/components/support/notification-settings";
import { AccountStatusFilter, UserManagement } from "@/components/admin/user-management";
import { RolesView } from "@/components/admin/roles-view";
import { ROLES_PAGE } from "@/lib/auth/access";
import { PageTabs } from "@/components/ui/page-tabs";
import { AuditView } from "./_components/audit-view";

const TABS = [
  { key: "users", label: "Accounts", View: UserManagement, Aside: AccountStatusFilter, needs: ["users.view"] },
  { key: "roles", label: "Roles & access", View: RolesView, needs: [ROLES_PAGE] },
  { key: "audit", label: "Audit Logs", View: AuditView, needs: ["audit.view"] },
  { key: "emails", label: "Notification emails", View: EmailNotificationSettings, needs: ["settings.view"] },
];

export default function SettingsPage() {
  return <PageTabs label="Settings sections" tabs={TABS} />;
}
