"use client";

import { useState, type FormEvent } from "react";
import { X } from "lucide-react";
import { supportApi, type NotificationSettings } from "@/lib/api/support";
import { useResource } from "@/lib/api/use-resource";
import { Can } from "@/lib/auth/access";
import { Button, Card, CardTitle } from "@/components/ui/primitives";
import { ErrorCard, InlineError, LoadingCard } from "@/components/ui/states";
import { errorMessage } from "@/lib/api/worker";

export function EmailNotificationSettings() {
  const { data, error, loading, reload, setData } = useResource(supportApi.settings);
  if (loading && !data) return <LoadingCard rows={3} />;
  if (error || !data) return <ErrorCard error={error} onRetry={reload} />;
  return <SettingsForm settings={data} onSave={setData} />;
}

function SettingsForm({ settings, onSave }: { settings: NotificationSettings; onSave: (value: NotificationSettings) => void }) {
  const [emails, setEmails] = useState(settings.emails);
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  function add(event: FormEvent) {
    event.preventDefault();
    const address = email.trim().toLowerCase();
    if (!address || emails.includes(address)) return;
    setEmails((current) => [...current, address]); setEmail(""); setSaved(false);
  }
  return <Card>
    <CardTitle>Notification emails</CardTitle>
    <p className="mb-3 text-sm text-muted">Receive support messages, replies and admin alerts at these addresses.</p>
    <Can need="settings.edit"><form onSubmit={add} className="flex max-w-xl items-center gap-2">
      <input type="email" required maxLength={254} aria-label="Notification email address" placeholder="team@company.com"
        value={email} onChange={(event) => setEmail(event.target.value)} disabled={busy || emails.length >= 20}
        className="min-w-0 flex-1 rounded-btn border border-line bg-surface px-3 py-2 text-sm text-navy" />
      <Button type="submit" variant="secondary" className="px-3 py-2" disabled={busy || emails.length >= 20}>Add</Button>
    </form></Can>
    <ul className="my-4 flex flex-wrap gap-2">
      {emails.map((address) => <li key={address} className="flex max-w-full items-center gap-2 rounded-full bg-cream px-3 py-1.5 text-sm text-navy">
        <span className="break-all">{address}</span><Can need="settings.edit"><button type="button" disabled={busy} aria-label={`Remove ${address}`}
          onClick={() => { setEmails((current) => current.filter((item) => item !== address)); setSaved(false); }}><X className="size-3.5" /></button></Can>
      </li>)}
    </ul>
    {!settings.email_configured && <p className="mb-3 text-sm text-warning-ink">Email sending needs setup. Messages will stay queued until it is ready.</p>}
    {!!settings.pending_emails && <p className="mb-3 text-xs text-muted">{settings.pending_emails} emails waiting to send</p>}
    <InlineError message={failure} />
    <div className="flex items-center gap-3">
      <Can need="settings.edit"><Button disabled={busy} onClick={async () => {
        setBusy(true); setFailure(null); setSaved(false);
        try { onSave(await supportApi.saveSettings(emails)); setSaved(true); }
        catch (cause) { setFailure(errorMessage(cause)); }
        finally { setBusy(false); }
      }}>{busy ? "Saving..." : "Save emails"}</Button></Can>
      {saved && <span role="status" className="text-sm text-success-ink">Saved</span>}
    </div>
  </Card>;
}
