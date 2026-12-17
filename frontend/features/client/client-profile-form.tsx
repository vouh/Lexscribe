"use client";

import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from "react";
import { LoaderCircle, RefreshCw, Save, ShieldCheck } from "lucide-react";
import { Badge, Card, CardTitle, PageHeader } from "@/components/ui/primitives";
import { ApiError, getClientProfile, updateClientProfile, type ClientProfileResponse } from "@/lib/api/client";

const fieldClass = "mt-1.5 h-11 w-full rounded-btn border border-line bg-white px-3.5 text-sm text-navy outline-none focus:border-violet focus:ring-2 focus:ring-violet/20 disabled:bg-bg disabled:text-muted";

export function ClientProfileForm() {
  const [profile, setProfile] = useState<ClientProfileResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const load = useCallback(async (quiet = false) => {
    if (!quiet) setLoading(true);
    setError("");
    try { setProfile(await getClientProfile()); }
    catch (cause) {
      if (cause instanceof ApiError && cause.status === 401) setError("Sign in to view your account profile.");
      else if (cause instanceof ApiError && cause.status === 404) setError("Client profile is not available yet. The service must map these fields to the existing user/profile schema.");
      else setError("We could not load your profile. Try again when the client service is reachable.");
    } finally { setLoading(false); }
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => { void load(); }, 0);
    return () => window.clearTimeout(timer);
  }, [load]);
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!profile) return;
    const form = new FormData(event.currentTarget);
    setSaving(true); setError(""); setNotice("");
    try {
      const updated = await updateClientProfile({
        full_name: String(form.get("full_name") ?? "").trim(),
        phone: String(form.get("phone") ?? "").trim() || null,
        firm_name: String(form.get("firm_name") ?? "").trim() || null,
        billing_email: String(form.get("billing_email") ?? "").trim() || null,
      });
      setProfile(updated);
      setNotice("Profile and billing contact were saved.");
    } catch (cause) {
      if (cause instanceof ApiError && cause.status === 404) setError("Profile editing is not available yet. No changes were saved.");
      else if (cause instanceof ApiError && cause.status === 422) setError("Check the name, phone, and billing email fields, then try again.");
      else setError("We could not save your changes. The service did not confirm an update.");
    } finally { setSaving(false); }
  }

  return <>
    <PageHeader eyebrow="Client Dashboard" title="Profile & billing" description="Manage the client contact details used for your orders and invoices." />
    {loading ? <div className="flex items-center gap-2 rounded-card border border-line bg-white p-6 text-sm text-muted"><LoaderCircle className="size-4 animate-spin" />Loading profile…</div> : !profile ? <div className="rounded-card border border-line bg-white p-5"><p role="alert" className="text-sm leading-6 text-warning-ink">{error || "Profile is unavailable."}</p><button type="button" onClick={() => void load()} className="mt-3 inline-flex items-center gap-2 text-sm font-semibold text-violet hover:underline"><RefreshCw className="size-4" /> Try again</button></div> : <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_320px]">
      <Card><CardTitle>Contact and billing</CardTitle><form onSubmit={save} className="grid gap-5 sm:grid-cols-2">
        <Field label="Full name"><input required name="full_name" autoComplete="name" maxLength={120} defaultValue={profile.full_name} className={fieldClass} /></Field>
        <Field label="Work email"><input type="email" value={profile.email} disabled className={fieldClass} /><span className="mt-1 block text-xs font-normal text-muted">Manage email changes through identity support.</span></Field>
        <Field label="Firm or organization"><input name="firm_name" autoComplete="organization" maxLength={160} defaultValue={profile.firm_name ?? ""} className={fieldClass} /></Field>
        <Field label="Phone"><input type="tel" name="phone" autoComplete="tel" maxLength={40} defaultValue={profile.phone ?? ""} className={fieldClass} /></Field>
        <Field label="Billing email"><input type="email" name="billing_email" autoComplete="email" maxLength={254} defaultValue={profile.billing_email ?? ""} className={fieldClass} /></Field>
        <div className="sm:col-span-2"><button type="submit" disabled={saving} className="inline-flex min-h-11 items-center gap-2 rounded-btn bg-amber px-5 py-2.5 text-sm font-bold text-navy hover:bg-amber-hover disabled:opacity-50">{saving ? <><LoaderCircle className="size-4 animate-spin" /> Saving…</> : <><Save className="size-4" /> Save profile</>}</button></div>
      </form>{error && <p role="alert" className="mt-5 rounded-lg border border-error/30 bg-error-tint px-4 py-3 text-sm text-error">{error}</p>}{notice && <p role="status" className="mt-5 rounded-lg border border-green/30 bg-success-tint px-4 py-3 text-sm text-navy-soft">{notice}</p>}</Card>
      <div className="space-y-6"><Card><CardTitle>Account security</CardTitle><div className="flex items-center justify-between gap-3"><span className="flex items-center gap-2 text-sm text-navy"><ShieldCheck className="size-4 text-violet" />Multi-factor authentication</span><Badge tone={profile.mfa_enabled ? "success" : "warning"}>{profile.mfa_enabled ? "Enabled" : "Not enabled"}</Badge></div><p className="mt-3 text-xs leading-5 text-muted">Identity settings and MFA enrollment are managed by the sign-in service.</p></Card><p className="text-xs leading-5 text-muted">Profile fields are sent to the client profile API. The backend must map them to existing schema fields; this screen does not create or imply new database tables.</p></div>
    </div>}
  </>;
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return <label className="block text-sm font-semibold text-navy">{label}{children}</label>;
}
