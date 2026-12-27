"use client";

import Link from "next/link";
import { useState } from "react";
import { UserCog } from "lucide-react";
import { api } from "@/lib/api/client";
import { useResource } from "@/lib/api/use-resource";
import { Button, Card } from "@/components/ui/primitives";
import { ErrorCard, LoadingCard } from "@/components/ui/states";
import { EmailNotificationSettings } from "@/components/support/notification-settings";
import { DashboardModal } from "@/components/ui/dashboard-modal";
import { UserManagement } from "@/components/admin/user-management";

type Readiness = { checks: { name: string; configured: boolean }[]; automatic_deletion_enabled: boolean; note: string };
export default function SettingsPage() {
  const [rolesOpen, setRolesOpen] = useState(false);
  return <div className="space-y-5">
    <div className="flex justify-end"><Button onClick={() => setRolesOpen(true)}><UserCog className="size-4" />Roles</Button></div>
    <EmailNotificationSettings /><ProductionReadiness />
    {rolesOpen && <DashboardModal title="Accounts & roles" onClose={() => setRolesOpen(false)} wide><UserManagement initialTab="all" compact /></DashboardModal>}
  </div>;
}

function ProductionReadiness() {
  const { data, error, loading, reload } = useResource(() => api<Readiness>("/admin/production-readiness"));
  if (loading && !data) return <LoadingCard rows={4} />;
  if (error) return <ErrorCard error={error} onRetry={reload} />;
  return <Card><div className="flex items-center justify-between gap-3">
    <h1 className="font-display text-2xl text-navy">Production readiness</h1><Button variant="secondary" onClick={reload}>Refresh</Button>
  </div><ul className="my-4 divide-y divide-line text-sm text-navy">
    {data?.checks.map(check => <li key={check.name} className="flex justify-between gap-3 py-3"><span>{check.name}</span>
      <span className={check.configured ? "text-success" : "text-error"}>{check.configured ? "Configured" : "Setup required"}</span></li>)}
  </ul><p className="text-sm text-muted">{data?.note}</p>
    <p className="mt-2 text-sm text-muted">Automatic deletion is disabled pending an approved retention and legal-hold policy. Launch delivery is unsigned.</p>
    <div className="mt-4 flex flex-wrap gap-4 text-sm text-violet"><Link href="/admin/payment-tiers">Pricing</Link><Link href="/admin/users">Roles and AI access</Link><Link href="/admin/resources">Publish approved worker agreement</Link></div>
  </Card>;
}
