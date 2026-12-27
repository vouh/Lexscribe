"use client";

import { useState } from "react";
import Link from "next/link";
import { Check, CheckCircle2, Circle, LayoutDashboard, Pencil, Plus, Star, Trash2, X } from "lucide-react";
import { Badge, Button, Card, CardTitle } from "@/components/ui/primitives";
import { errorMessage, workerApi } from "@/lib/api/worker";
import { dateFmt, verificationMeta } from "@/lib/worker-labels";
import { ErrorCard, InlineError, LoadingCard } from "@/components/ui/states";
import type { Certification, Profile } from "@/lib/api/worker-types";
import { useResource } from "@/lib/api/use-resource";

const SKILLS = ["transcription", "proofreading", "ai verification", "redaction", "timestamps", "speaker id"];

function Stat({ value, label }: { value: React.ReactNode; label: string }) {
  return (
    <div className="flex flex-col items-center gap-1.5">
      <span className="font-display text-2xl font-bold tracking-tight text-navy">{value}</span>
      <span className="text-[10px] font-bold uppercase tracking-[0.15em] text-muted">{label}</span>
    </div>
  );
}

export function ProfileView() {
  const { data, error, loading, reload, setData } = useResource(() => workerApi.profile());
  if (loading && !data) return <LoadingCard rows={6} />;
  if (error || !data) return <ErrorCard error={error} onRetry={reload} />;
  return <ProfileShell profile={data} onSaved={setData} />;
}

function ProfileShell({ profile, onSaved }: { profile: Profile; onSaved: (p: Profile) => void }) {
  const [editing, setEditing] = useState(false);
  const initials = profile.full_name
    .split(" ")
    .map((p) => p[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

  return (
    <div className="w-full pb-10">
      {!profile.nda_signed && <Link href="/worker/agreement" className="mb-4 block rounded-btn border border-line bg-surface p-3 text-sm font-semibold text-violet">
        Read and sign the confidentiality agreement
      </Link>}
      {/* GS Deck–style banner restyled with LexScribe navy/amber */}
      <div className="relative h-44 overflow-hidden rounded-card bg-gradient-to-br from-navy via-navy-2 to-navy md:h-52">
        <div className="absolute inset-0 bg-[radial-gradient(600px_200px_at_80%_0%,rgba(240,164,1,0.22),transparent_65%)]" />
        <div className="absolute inset-0 bg-[radial-gradient(500px_220px_at_15%_100%,rgba(168,219,247,0.18),transparent_60%)]" />
      </div>

      <div className="relative -mt-24 px-4 md:-mt-28 md:px-10">
        <div className="relative rounded-card border border-line/60 bg-surface px-6 pb-8 pt-16 shadow-card">
          <div
            className="absolute -top-12 left-1/2 flex size-24 -translate-x-1/2 items-center justify-center rounded-full bg-gradient-to-br from-amber to-amber-hover text-3xl font-black text-on-accent shadow-xl"
            style={{ border: "4px solid var(--color-surface, #fff)" }}
          >
            {initials}
            <span className="absolute bottom-0.5 right-0.5 flex size-6 items-center justify-center rounded-full bg-navy text-amber">
              <Star size={13} fill="currentColor" />
            </span>
          </div>

          <Link
            href="/worker"
            className="absolute left-6 top-5 flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.15em] text-violet hover:underline"
          >
            <LayoutDashboard size={16} />
            Dashboard
          </Link>

          {!editing ? (
            <button
              type="button"
              onClick={() => setEditing(true)}
              className="absolute right-6 top-5 inline-flex items-center gap-2 rounded-btn bg-amber px-4 py-2 text-xs font-semibold text-on-accent hover:bg-amber-hover"
            >
              <Pencil size={14} />
              Edit
            </button>
          ) : null}

          <div className="mt-2 text-center">
            <h1 className="font-display text-3xl font-bold tracking-tight text-navy md:text-4xl">
              {profile.full_name}
            </h1>
            <p className="mt-1.5 text-sm capitalize text-muted">{profile.role.replace("_", " ")}</p>
            <p className="mt-3 text-sm text-navy-soft">{profile.email}</p>
          </div>

          <div className="mx-2 mb-6 mt-7 border-t border-line md:mx-10" />

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <Stat value={profile.pay_tier || "unassigned"} label="Pay Tier" />
            <Stat
              value={
                <span className={profile.verification_status === "verified" ? "text-green" : "text-muted"}>
                  {verificationMeta[profile.verification_status]?.label ?? profile.verification_status}
                </span>
              }
              label="Status"
            />
            <Stat value={profile.csr_eligible ? "CSR eligible" : "Not CSR"} label="Certification" />
          </div>
        </div>
      </div>

      <div className="mt-8 flex flex-wrap items-center gap-4 rounded-card border border-line/60 bg-surface px-6 py-5 shadow-card">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-amber/15 text-amber">
          <Star size={18} />
        </span>
        <div className="min-w-0">
          <p className="text-[10px] font-bold uppercase tracking-[0.15em] text-muted">Quality</p>
          <p className="mt-0.5 text-sm font-bold text-navy">
            Tier {profile.quality.tier}
            {profile.quality.index !== null && (
              <span className="font-normal text-muted"> · index {profile.quality.index}</span>
            )}
          </p>
        </div>
        <p className="ml-auto text-sm text-muted">
          Assessment {profile.assessment_current ? "current" : "expired / missing"}
        </p>
      </div>

      <div className="mt-8 grid gap-6 xl:grid-cols-[1fr_360px]">
        <ProfileForm
          profile={profile}
          editing={editing}
          onCancel={() => setEditing(false)}
          onSaved={(p) => {
            onSaved(p);
            setEditing(false);
          }}
        />
        <Gates profile={profile} />
      </div>
    </div>
  );
}

function Gate({ ok, label, detail }: { ok: boolean; label: string; detail?: string }) {
  return (
    <li className="flex items-start gap-3">
      {ok ? (
        <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-green" aria-label="Done" />
      ) : (
        <Circle className="mt-0.5 size-4 shrink-0 text-muted" aria-label="Not done" />
      )}
      <span>
        <span className="text-navy">{label}</span>
        {detail && <span className="block text-xs text-muted">{detail}</span>}
      </span>
    </li>
  );
}

function Gates({ profile: p }: { profile: Profile }) {
  return (
    <Card>
      <CardTitle>Eligibility</CardTitle>
      <dl className="mb-5 grid grid-cols-2 gap-y-2 text-sm">
        <dt className="text-muted">Verification</dt>
        <dd>
          <Badge tone={verificationMeta[p.verification_status].tone}>{verificationMeta[p.verification_status].label}</Badge>
        </dd>
        <dt className="text-muted">Clearance</dt>
        <dd className="capitalize text-navy">{p.clearance_level}</dd>
        <dt className="text-muted">Texas CSR</dt>
        <dd className="text-navy">{p.csr_eligible ? "Eligible to certify" : "Not eligible"}</dd>
        <dt className="text-muted">Quality tier</dt>
        <dd className="text-navy">
          {p.quality.tier}
          {p.quality.index !== null && ` · ${p.quality.index}`}
        </dd>
      </dl>
      <ul className="space-y-3 text-sm">
        <Gate ok={p.verification_status === "verified"} label="Profile verified by an administrator" />
        <Gate ok={p.nda_signed} label="Confidentiality agreement signed" />
        <Gate ok={p.onboarding_test_passed} label="Onboarding formatting test passed" />
        <Gate
          ok={p.assessment_current}
          label="15-minute pre-shift assessment"
          detail={
            p.last_assessment_passed_at
              ? `Last passed ${dateFmt.format(new Date(p.last_assessment_passed_at))}`
              : "Not taken yet — open Assessments"
          }
        />
      </ul>
      <Link href="/worker/assessments" className="mt-4 inline-flex text-sm font-semibold text-violet hover:underline">
        Go to Assessments
      </Link>
    </Card>
  );
}

function ProfileForm({
  profile,
  editing,
  onCancel,
  onSaved,
}: {
  profile: Profile;
  editing: boolean;
  onCancel: () => void;
  onSaved: (p: Profile) => void;
}) {
  const [skills, setSkills] = useState<string[]>(profile.skills);
  const [certs, setCerts] = useState<Certification[]>(profile.certifications);
  const [csr, setCsr] = useState(profile.csr_number ?? "");
  const [country, setCountry] = useState(profile.country ?? "");
  const [phone, setPhone] = useState(profile.phone ?? "");
  const [residence, setResidence] = useState(profile.residence ?? "");
  const [mmName, setMmName] = useState(profile.mobile_money_name ?? "");
  const [mmProvider, setMmProvider] = useState(profile.mobile_money_provider ?? "");
  const [currency, setCurrency] = useState(profile.payout_currency || "USD");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  const toggle = (s: string) => setSkills((cur) => (cur.includes(s) ? cur.filter((x) => x !== s) : [...cur, s]));

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setSaved(false);
    try {
      const p = await workerApi.updateProfile({
        skills,
        certifications: certs.filter((c) => c.name.trim() && c.issuer.trim()),
        csr_number: csr.trim() || null,
        country: country.trim() || null,
        phone: phone.trim() || null,
        residence: residence.trim() || null,
        mobile_money_name: mmName.trim() || null,
        mobile_money_provider: mmProvider.trim() || null,
        payout_currency: currency.trim().toUpperCase() || "USD",
      });
      onSaved(p);
      setSaved(true);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Card>
      <CardTitle>Profile details</CardTitle>
      {!editing ? (
        <dl className="grid gap-y-3 text-sm sm:grid-cols-[140px_1fr]">
          <dt className="text-muted">Country</dt>
          <dd className="text-navy">{profile.country || "—"}</dd>
          <dt className="text-muted">Phone</dt>
          <dd className="text-navy">{profile.phone || "—"}</dd>
          <dt className="text-muted">Residence</dt>
          <dd className="text-navy">{profile.residence || "—"}</dd>
          <dt className="text-muted">Pay tier</dt>
          <dd className="text-navy">{profile.pay_tier || "unassigned"}</dd>
          <dt className="text-muted">Payout currency</dt>
          <dd className="text-navy">{profile.payout_currency || "USD"}</dd>
          <dt className="text-muted">Mobile money</dt>
          <dd className="text-navy">
            {profile.mobile_money_name
              ? `${profile.mobile_money_name}${profile.mobile_money_provider ? ` · ${profile.mobile_money_provider}` : ""}`
              : "—"}
          </dd>
          <dt className="text-muted">Skills</dt>
          <dd className="capitalize text-navy">{profile.skills.join(", ") || "—"}</dd>
          <dt className="text-muted">Certifications</dt>
          <dd className="text-navy">
            {profile.certifications.length
              ? profile.certifications.map((c) => `${c.name} (${c.issuer})`).join("; ")
              : "—"}
          </dd>
          <dt className="text-muted">CSR number</dt>
          <dd className="text-navy">{profile.csr_number || "—"}</dd>
        </dl>
      ) : (
        <form onSubmit={save} className="space-y-6">
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block text-sm">
              <span className="mb-1 block font-semibold text-navy">Country</span>
              <input value={country} onChange={(e) => setCountry(e.target.value)} className="w-full rounded-btn border border-line px-3 py-2" />
            </label>
            <label className="block text-sm">
              <span className="mb-1 block font-semibold text-navy">Phone</span>
              <input value={phone} onChange={(e) => setPhone(e.target.value)} className="w-full rounded-btn border border-line px-3 py-2" placeholder="+254…" />
            </label>
            <label className="block text-sm sm:col-span-2">
              <span className="mb-1 block font-semibold text-navy">Residence</span>
              <input value={residence} onChange={(e) => setResidence(e.target.value)} className="w-full rounded-btn border border-line px-3 py-2" />
            </label>
            <label className="block text-sm">
              <span className="mb-1 block font-semibold text-navy">Mobile money name</span>
              <input value={mmName} onChange={(e) => setMmName(e.target.value)} className="w-full rounded-btn border border-line px-3 py-2" />
            </label>
            <label className="block text-sm">
              <span className="mb-1 block font-semibold text-navy">Provider</span>
              <input value={mmProvider} onChange={(e) => setMmProvider(e.target.value)} className="w-full rounded-btn border border-line px-3 py-2" placeholder="M-Pesa / Airtel Money" />
            </label>
            <label className="block text-sm">
              <span className="mb-1 block font-semibold text-navy">Payout currency</span>
              <input value={currency} onChange={(e) => setCurrency(e.target.value.toUpperCase())} maxLength={3} className="w-24 rounded-btn border border-line px-3 py-2" />
            </label>
            <p className="self-end text-xs text-muted">Pay tier is assigned by an administrator.</p>
          </div>

          <fieldset>
            <legend className="mb-2 text-sm font-semibold text-navy">Skills</legend>
            <div className="flex flex-wrap gap-2">
              {[...new Set([...SKILLS, ...skills])].map((s) => (
                <label
                  key={s}
                  className="flex cursor-pointer items-center gap-2 rounded-pill border border-line px-3 py-1.5 text-sm capitalize text-navy has-[:checked]:border-violet has-[:checked]:bg-cream"
                >
                  <input type="checkbox" checked={skills.includes(s)} onChange={() => toggle(s)} className="accent-violet" />
                  {s}
                </label>
              ))}
            </div>
          </fieldset>

          <fieldset>
            <legend className="mb-2 text-sm font-semibold text-navy">Certifications</legend>
            <div className="space-y-2">
              {certs.map((c, i) => (
                <div key={i} className="flex flex-wrap gap-2">
                  <input
                    aria-label="Certification name"
                    placeholder="Certification"
                    value={c.name}
                    onChange={(e) => setCerts(certs.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))}
                    className="min-w-40 flex-1 rounded-btn border border-line bg-surface px-3 py-2 text-sm"
                  />
                  <input
                    aria-label="Issuing body"
                    placeholder="Issuing body"
                    value={c.issuer}
                    onChange={(e) => setCerts(certs.map((x, j) => (j === i ? { ...x, issuer: e.target.value } : x)))}
                    className="min-w-40 flex-1 rounded-btn border border-line bg-surface px-3 py-2 text-sm"
                  />
                  <button
                    type="button"
                    aria-label="Remove certification"
                    onClick={() => setCerts(certs.filter((_, j) => j !== i))}
                    className="px-2 text-muted hover:text-error"
                  >
                    <Trash2 className="size-4" />
                  </button>
                </div>
              ))}
              <button
                type="button"
                onClick={() => setCerts([...certs, { name: "", issuer: "" }])}
                className="inline-flex items-center gap-1 text-sm font-semibold text-violet hover:underline"
              >
                <Plus className="size-4" /> Add certification
              </button>
            </div>
          </fieldset>

          <label className="block">
            <span className="mb-2 block text-sm font-semibold text-navy">Texas CSR number</span>
            <input
              value={csr}
              onChange={(e) => setCsr(e.target.value)}
              placeholder="Leave blank if you are not a CSR"
              className="w-full max-w-xs rounded-btn border border-line bg-surface px-3 py-2 text-sm"
            />
          </label>

          <InlineError message={error} />
          <div className="flex items-center gap-3">
            <Button type="submit" disabled={saving}>
              <Check className="size-4" />
              {saving ? "Saving…" : "Save"}
            </Button>
            <Button type="button" variant="secondary" onClick={onCancel} disabled={saving}>
              <X className="size-4" />
              Cancel
            </Button>
            {saved && <span className="text-sm text-green">Saved.</span>}
          </div>
        </form>
      )}
    </Card>
  );
}
