"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Check, KeyRound, X } from "lucide-react";
import { Button, Card, CardTitle } from "@/components/ui/primitives";
import { ErrorCard, InlineError, LoadingCard } from "@/components/ui/states";
import { inputClass } from "@/components/ui/data-table";
import { accountApi } from "@/lib/api/operations";
import { useResource } from "@/lib/api/use-resource";
import { errorMessage } from "@/lib/api/worker";
import { dateOnly, words } from "@/lib/order-labels";
import { ProfileHeader } from "./profile-header";

/** The worker profile's shared design, with account fields for clients and admins. */
export function AccountProfileView({ dashboardHref }: { dashboardHref: "/admin" | "/client" }) {
  const { data, error, loading, reload, setData } = useResource(accountApi.profile);
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  if (loading && !data) return <LoadingCard rows={6} />;
  if (error || !data) return <ErrorCard error={error} onRetry={reload} />;

  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    setBusy(true); setSaved(false); setFailure(null);
    try {
      setData(await accountApi.updateProfile({ full_name: String(form.get("full_name")), username: String(form.get("username")) }));
      setSaved(true); setEditing(false); router.refresh();
    } catch (err) { setFailure(errorMessage(err)); } finally { setBusy(false); }
  }

  const details = [
    ["Full name", data.full_name], ["Username", data.username], ["Email", data.email],
    ["Role", words(data.role)], ["Member since", dateOnly(data.created_at)],
  ];
  return <div className="w-full pb-10">
    <ProfileHeader fullName={data.full_name} role={data.role} email={data.email} dashboardHref={dashboardHref}
      editing={editing} onEdit={() => { setEditing(true); setSaved(false); setFailure(null); }} stats={[
        { label: "Username", value: data.username },
        { label: "Role", value: <span className="capitalize">{words(data.role)}</span> },
        { label: "Member since", value: dateOnly(data.created_at) },
      ]} />

    <div className="mt-8 flex flex-wrap items-center gap-4 rounded-card border border-line/60 bg-surface px-6 py-5 shadow-card">
      <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-amber/15 text-amber"><KeyRound size={18} aria-hidden /></span>
      <div><p className="text-[10px] font-bold uppercase tracking-[0.15em] text-muted">Security</p><p className="mt-0.5 text-sm font-bold text-navy">Account password</p></div>
      <Link href="/change-password" className="ml-auto text-sm font-semibold text-violet hover:underline">Change password</Link>
    </div>

    <div className="mt-8"><Card>
      <CardTitle>Profile details</CardTitle>
      {!editing ? <dl className="grid gap-y-3 text-sm sm:grid-cols-[140px_1fr]">
        {details.map(([label, value]) => <div key={label} className="contents"><dt className="text-muted">{label}</dt><dd className="break-words text-navy [overflow-wrap:anywhere]">{value}</dd></div>)}
      </dl> : <form onSubmit={save} className="space-y-4 text-sm text-navy" onChange={() => { setSaved(false); setFailure(null); }}>
        <fieldset disabled={busy} className="grid gap-3 sm:grid-cols-2">
          <label className="block font-semibold">Full name<input name="full_name" required minLength={2} maxLength={200} defaultValue={data.full_name} autoComplete="name" className={`${inputClass} font-normal`} /></label>
          <label className="block font-semibold">Username<input name="username" required minLength={2} maxLength={64} pattern="[A-Za-z][A-Za-z0-9._\-]*" title="Start with a letter; use letters, numbers, dots, dashes or underscores" defaultValue={data.username} autoComplete="username" className={`${inputClass} font-normal`} /></label>
        </fieldset>
        <InlineError message={failure} />
        <div className="flex flex-wrap items-center gap-3">
          <Button type="submit" disabled={busy}><Check className="size-4" />{busy ? "Saving…" : "Save changes"}</Button>
          <Button type="button" variant="secondary" disabled={busy} onClick={() => { setEditing(false); setFailure(null); }}><X className="size-4" />Cancel</Button>
        </div>
      </form>}
      {saved && <p role="status" className="mt-4 flex items-center gap-2 text-sm text-success-ink"><Check className="size-4" />Saved</p>}
    </Card></div>
  </div>;
}
