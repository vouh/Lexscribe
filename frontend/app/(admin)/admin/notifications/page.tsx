"use client";

import { useState, type FormEvent } from "react";
import { Badge, Button, Card } from "@/components/ui/primitives";
import { ErrorCard, InlineError, LoadingCard } from "@/components/ui/states";
import { inputClass } from "@/components/ui/data-table";
import { operationsApi, type NotificationTemplate } from "@/lib/api/operations";
import { useResource } from "@/lib/api/use-resource";
import { errorMessage } from "@/lib/api/worker";
import { words } from "@/lib/order-labels";

export default function NotificationTemplatesPage() {
  const { data, error, loading, reload, setData } = useResource(operationsApi.templates);
  if (loading && !data) return <LoadingCard rows={8} />;
  if (error || !data) return <ErrorCard error={error} onRetry={reload} />;
  return (
    <div className="space-y-6">
      <p className="max-w-3xl text-sm text-muted">
        Wording for dashboard notifications and their emails. {"{reference}"} becomes the order reference and {"{detail}"} the reason, role or amount. Keep client names and matter details out of these messages.
      </p>
      {[...new Set(data.map((t) => t.audience))].map((audience) => (
        <Card key={audience}>
          <h2 className="mb-2 font-display text-lg font-semibold text-navy">Sent to: {audience.toLowerCase()}</h2>
          {data.filter((t) => t.audience === audience).map((t) => <Template key={`${t.kind}-${t.title}-${t.body}-${t.email}`} template={t} onSaved={setData} />)}
        </Card>
      ))}
    </div>
  );
}

function Template({ template, onSaved }: { template: NotificationTemplate; onSaved: (all: NotificationTemplate[]) => void }) {
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  async function act(work: () => Promise<NotificationTemplate[]>) {
    setBusy(true); setFailure(null);
    try { onSaved(await work()); } catch (e) { setFailure(errorMessage(e)); } finally { setBusy(false); }
  }
  function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    void act(() => operationsApi.saveTemplate(template.kind, { title: String(form.get("title")), body: String(form.get("body")), email: form.get("email") === "on" }));
  }
  return (
    <details className="border-t border-line-neutral py-3 text-sm text-navy">
      <summary className="flex cursor-pointer flex-wrap items-center gap-3">
        <span className="font-semibold">{template.title}</span>
        <Badge tone={template.email ? "info" : "neutral"}>{template.email ? "Dashboard and email" : "Dashboard only"}</Badge>
        {template.customized && <Badge tone="warning">Edited</Badge>}
      </summary>
      <form onSubmit={save} className="mt-3 max-w-2xl space-y-3" aria-label={words(template.kind)}>
        <label className="block">Title<input name="title" required minLength={3} maxLength={160} defaultValue={template.title} className={inputClass} /></label>
        <label className="block">Message<textarea name="body" required maxLength={1000} rows={2} defaultValue={template.body} className={inputClass} /></label>
        <label className="flex items-center gap-2"><input name="email" type="checkbox" defaultChecked={template.email} />Also send by email</label>
        <InlineError message={failure} />
        <div className="flex gap-3"><Button disabled={busy}>Save</Button>
          {template.customized && <Button type="button" variant="secondary" disabled={busy} onClick={() => void act(() => operationsApi.restoreTemplate(template.kind))}>Restore default</Button>}</div>
      </form>
    </details>
  );
}
