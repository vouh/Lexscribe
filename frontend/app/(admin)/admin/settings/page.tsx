"use client";

import { UserManagement } from "@/components/admin/user-management";
import { PageTabs } from "@/components/ui/page-tabs";
import { AuditView } from "./_components/audit-view";
import { SystemView } from "./_components/system-view";

const UsersView = () => <UserManagement />;

const TABS = [
  { key: "users", label: "Users & Roles", View: UsersView },
  { key: "audit", label: "Audit Logs", View: AuditView },
  { key: "system", label: "System", View: SystemView },
];

export default function SettingsPage() {
  return <PageTabs label="Settings sections" tabs={TABS} />;
}
