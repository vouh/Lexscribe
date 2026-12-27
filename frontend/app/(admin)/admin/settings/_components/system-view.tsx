"use client";

import { EmailNotificationSettings } from "@/components/support/notification-settings";
import { Badge, Button, Card, CardTitle } from "@/components/ui/primitives";
import { ErrorCard, LoadingCard } from "@/components/ui/states";
import { api } from "@/lib/api/client";
import { useResource } from "@/lib/api/use-resource";

type Readiness = { checks: { name: string; configured: boolean }[]; automatic_deletion_enabled: boolean; note: string };

export function SystemView() {
  return <div className="space-y-6"><EmailNotificationSettings /><ProductionReadiness /></div>;
}

function ProductionReadiness() {
  const { data, error, loading, reload } = useResource(() => api<Readiness>("/admin/production-readiness"));
  if (loading && !data) return <LoadingCard rows={4} />;
  if (error || !data) return <ErrorCard error={error} onRetry={reload} />;
  return (
    <Card>
      <CardTitle action={<Button variant="secondary" onClick={reload}>Refresh</Button>}>Production readiness</CardTitle>
      <ul className="mb-4 divide-y divide-line-neutral text-sm text-navy">
        {data.checks.map((check) => (
          <li key={check.name} className="flex items-center justify-between gap-3 py-3"><span>{check.name}</span><Badge tone={check.configured ? "success" : "error"}>{check.configured ? "Configured" : "Setup required"}</Badge></li>
        ))}
      </ul>
      <p className="text-sm text-muted">{data.note}</p>
      <p className="mt-2 text-sm text-muted">Automatic deletion is disabled pending an approved retention and legal-hold policy. Launch delivery is unsigned.</p>
    </Card>
  );
}
