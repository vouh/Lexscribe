"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { Button, Card, CardTitle } from "@/components/ui/primitives";
import { ErrorCard, InlineError, LoadingCard } from "@/components/ui/states";
import { inputClass } from "@/components/ui/data-table";
import { accountApi } from "@/lib/api/operations";
import { useResource } from "@/lib/api/use-resource";
import { errorMessage } from "@/lib/api/worker";
import { dateOnly, words } from "@/lib/order-labels";

/** Name and username for client and admin accounts. Workers have their own qualification profile. */
export function AccountProfileView() {
  const { data, error, loading, reload, setData } = useResource(accountApi.profile);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  if (loading && !data) return <LoadingCard rows={4} />;
  if (error || !data) return <ErrorCard error={error} onRetry={reload} />;

  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    setBusy(true); setSaved(false); setFailure(null);
    try {
      setData(await accountApi.updateProfile({ full_name: String(form.get("full_name")), username: String(form.get("username")) }));
      setSaved(true);
    } catch (err) { setFailure(errorMessage(err)); } finally { setBusy(false); }
  }

  return (
    <div className="grid max-w-4xl gap-6 lg:grid-cols-[1.4fr_1fr]">
      <Card>
        <CardTitle>Your details</CardTitle>
        <form onSubmit={save} className="space-y-4 text-sm text-navy" onChange={() => setSaved(false)}>
          <label className="block">Full name<input name="full_name" required minLength={2} maxLength={200} defaultValue={data.full_name} autoComplete="name" className={inputClass} /></label>
          <label className="block">Username
            <input name="username" required minLength={2} maxLength={64} pattern="[A-Za-z][A-Za-z0-9._\-]*" title="Start with a letter; use letters, numbers, dots, dashes or underscores"
              defaultValue={data.username} autoComplete="username" className={inputClass} />
          </label>
          <InlineError message={failure} />
          <div className="flex items-center gap-3"><Button disabled={busy}>{busy ? "Saving…" : "Save changes"}</Button>
            {saved && <span role="status" className="text-success-ink">Saved</span>}</div>
        </form>
      </Card>
      <Card>
        <CardTitle>Account</CardTitle>
        <dl className="space-y-3 text-sm text-navy">
          <div><dt className="text-xs text-muted">Email</dt><dd className="break-all">{data.email}</dd></div>
          <div><dt className="text-xs text-muted">Role</dt><dd>{words(data.role)}</dd></div>
          <div><dt className="text-xs text-muted">Member since</dt><dd>{dateOnly(data.created_at)}</dd></div>
        </dl>
        <Link href="/change-password" className="mt-5 inline-block text-sm font-semibold text-violet">Change password</Link>
      </Card>
    </div>
  );
}
