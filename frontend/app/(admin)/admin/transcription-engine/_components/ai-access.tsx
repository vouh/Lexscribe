"use client";

import Link from "next/link";
import { useState } from "react";
import { Badge, Button, Card } from "@/components/ui/primitives";
import { ErrorCard, InlineError, LoadingCard } from "@/components/ui/states";
import { adminApi } from "@/lib/api/admin";
import { useResource } from "@/lib/api/use-resource";
import { useCan } from "@/lib/auth/access";
import { errorMessage } from "@/lib/api/worker";

export function AiAccess() {
  const { data, error, loading, reload, setData } = useResource(adminApi.aiAccess);
  const can = useCan();
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  if (loading && !data) return <LoadingCard rows={2} />;
  if (error || !data) return <ErrorCard error={error} onRetry={reload} />;
  return <Card className="space-y-3">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <span className="text-sm font-semibold text-navy">AI transcription</span>
      <div className="flex items-center gap-3">
        <Badge tone={data.enabled ? "success" : "neutral"}>{data.enabled ? "Enabled" : "Disabled"}</Badge>
        {can("settings.edit") && <Button disabled={busy} variant={data.enabled ? "secondary" : "primary"} onClick={async () => {
          setBusy(true); setFailure(null);
          try { setData(await adminApi.setAiAccess(!data.enabled)); }
          catch (cause) { setFailure(errorMessage(cause)); }
          finally { setBusy(false); }
        }}>{busy ? "Saving…" : data.enabled ? "Disable AI" : "Enable AI"}</Button>}
      </div>
    </div>
    <InlineError message={failure} />
    {can("users.view") && <Link href="/admin/settings?tab=users" className="inline-block text-sm font-semibold text-violet hover:underline">Expert access</Link>}
  </Card>;
}
