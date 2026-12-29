"use client";

import { QualityBadge, QUALITY_CATEGORIES } from "@/components/ui/quality-badge";
import type { Quality } from "@/lib/api/worker-types";
import { Modal } from "@/components/ui/modal";
import { FloatingSearch } from "@/components/ui/floating-search";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { Star, Trophy, Users } from "lucide-react";
import { Badge, Button, Card, EmptyState } from "@/components/ui/primitives";
import { ErrorCard, InlineError, LoadingCard } from "@/components/ui/states";
import { DashboardModal } from "@/components/ui/dashboard-modal";
import { DataTable, inputClass } from "@/components/ui/data-table";
import { api } from "@/lib/api/client";
import { useResource } from "@/lib/api/use-resource";
import { useCan } from "@/lib/auth/access";
import { errorMessage } from "@/lib/api/worker";
import { FORMAT_LABEL, words } from "@/lib/order-labels";
import { WorkerReviewDialog } from "./_components/worker-review-dialog";
import { LeaderboardView } from "./_components/leaderboard-view";

type Worker = {
  quality: Quality; id: string; name: string; email: string; role: string; verification_status: string; clearance_level: string; jurisdictions: string[];
  transcript_types: string[]; nda_signed: boolean; onboarding_passed: boolean; csr_number: string | null; csr_eligible: boolean;
};

export default function WorkersPage() {
  const { data, error, loading, reload } = useResource(() => api<Worker[]>("/admin/workers"));
  const can = useCan();
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<Worker | null>(null);
  const [reviewing, setReviewing] = useState<Worker | null>(null);
  const [grading, setGrading] = useState<Worker | null>(null);
  const [ranking, setRanking] = useState(false);
  if (loading && !data) return <LoadingCard rows={6} />;
  if (error || !data) return <ErrorCard error={error} onRetry={reload} />;
  const workers = data.filter((w) => `${w.name} ${w.email}`.toLowerCase().includes(query.trim().toLowerCase()));
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <FloatingSearch value={query} onChange={setQuery} label="Search experts" placeholder="Search experts" />
        <div className="flex flex-wrap gap-2">
          <Link href="/admin/workers/reviews" className="inline-flex items-center justify-center gap-2 rounded-btn border border-line bg-surface px-5 py-2.5 text-sm font-semibold text-navy hover:bg-cream"><Star className="size-4" aria-hidden />Reviews</Link>
          <Button onClick={() => setRanking(true)}><Trophy className="size-4" aria-hidden />Leaderboard</Button>
        </div>
      </div>
      <Card>
        {workers.length === 0 ? <EmptyState icon={Users} title="No experts found" description="" /> :
          <DataTable headers={["Expert", "Skill level", "Role", "Verification", "NDA", "Onboarding", "Clearance", ""]} minWidth={850}>
            {workers.map((worker) => <tr key={worker.id}>
              <td><span className="block font-semibold">{worker.name}</span><span className="text-xs text-muted">{worker.email}</span></td>
              <td><QualityBadge quality={worker.quality} /></td>
              <td>{words(worker.role)}</td>
              <td><Badge tone={worker.verification_status === "verified" ? "success" : worker.verification_status === "rejected" ? "error" : "warning"}>{words(worker.verification_status)}</Badge></td>
              <td><Badge tone={worker.nda_signed ? "success" : "warning"}>{worker.nda_signed ? "Signed" : "Required"}</Badge></td>
              <td><Badge tone={worker.onboarding_passed ? "success" : "warning"}>{worker.onboarding_passed ? "Passed" : "Required"}</Badge></td>
              <td>{words(worker.clearance_level)}</td>
              <td><div className="flex justify-end gap-2">
                {can("workers.edit") && <Button variant="secondary" className="px-3 py-1.5" onClick={() => setGrading(worker)}>Skill level</Button>}
                {can("workers.edit") && <Button variant="secondary" className="px-3 py-1.5" onClick={() => setReviewing(worker)} aria-label={`Review ${worker.name}`}>Review</Button>}
                <Button variant="secondary" className="px-3 py-1.5" onClick={() => setSelected(worker)} aria-label={`Details for ${worker.name}`}>Details</Button>
              </div></td>
            </tr>)}
          </DataTable>}
      </Card>
      {grading && <SkillDialog worker={grading} onClose={() => setGrading(null)} onSaved={() => { reload(); setGrading(null); }} />}
      {ranking && <DashboardModal title="Leaderboard" onClose={() => setRanking(false)}><LeaderboardView /></DashboardModal>}
      {reviewing && <WorkerReviewDialog worker={reviewing} onClose={() => setReviewing(null)} />}
      {selected && <DashboardModal title={selected.name} onClose={() => setSelected(null)}>
        <WorkerCard worker={selected} onSaved={() => { reload(); setSelected(null); }} />
      </DashboardModal>}
    </div>
  );
}

function WorkerCard({ worker, onSaved }: { worker: Worker; onSaved: () => void }) {
  const [busy, setBusy] = useState(false);
  const readOnly = !useCan()("workers.edit");
  const [saved, setSaved] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const element = e.currentTarget;
    const form = new FormData(element);
    setBusy(true); setSaved(false); setFailure(null);
    try {
      await api(`/admin/workers/${worker.id}/qualification`, {
        method: "PUT",
        body: JSON.stringify({
          verification_status: form.get("verification_status"), clearance_level: form.get("clearance_level"),
          jurisdictions: form.get("texas") ? ["Texas"] : [], transcript_types: form.getAll("transcript_types"),
          csr_eligible: form.get("csr_eligible") === "on", review_notes: form.get("notes"),
        }),
      });
      (element.elements.namedItem("notes") as HTMLInputElement).value = "";
      setSaved(true);
      onSaved();
    } catch (err) { setFailure(errorMessage(err)); } finally { setBusy(false); }
  }

  return (
    <Card>
      <div className="flex flex-wrap items-center gap-2">
        <p className="mr-2 text-sm text-muted">{words(worker.role)} · {worker.email}</p>
        <Badge tone={worker.nda_signed ? "success" : "warning"}>{worker.nda_signed ? "NDA signed" : "NDA required"}</Badge>
        <Badge tone={worker.onboarding_passed ? "success" : "warning"}>{worker.onboarding_passed ? "Onboarding passed" : "Onboarding required"}</Badge>
        {worker.csr_number && <Badge tone={worker.csr_eligible ? "success" : "neutral"}>CSR {worker.csr_number} {worker.csr_eligible ? "verified" : "not verified"}</Badge>}
      </div>
      <form onSubmit={save} inert={readOnly} className={`mt-4 grid gap-4 text-sm text-navy md:grid-cols-2 xl:grid-cols-4 ${readOnly ? "opacity-70" : ""}`}>
        <label>Verification
          <select name="verification_status" defaultValue={worker.verification_status} className={inputClass}><option value="pending">Pending</option><option value="verified">Verified</option><option value="rejected">Rejected</option></select>
        </label>
        <label>Clearance
          <select name="clearance_level" defaultValue={worker.clearance_level} className={inputClass}><option value="standard">Standard</option><option value="confidential">Confidential</option><option value="restricted">Restricted</option></select>
        </label>
        <fieldset className="flex flex-wrap items-center gap-x-4 gap-y-1 xl:col-span-2">
          <legend className="mb-1">Approved for</legend>
          <label className="flex items-center gap-2"><input name="texas" type="checkbox" defaultChecked={worker.jurisdictions.includes("Texas")} />Texas</label>
          {Object.entries(FORMAT_LABEL).map(([value, label]) => (
            <label key={value} className="flex items-center gap-2"><input name="transcript_types" type="checkbox" value={value} defaultChecked={worker.transcript_types.includes(value)} />{label}</label>
          ))}
          <label className="flex items-center gap-2"><input name="csr_eligible" type="checkbox" defaultChecked={worker.csr_eligible} disabled={!worker.csr_number} />CSR license checked{!worker.csr_number && " (no number on file)"}</label>
        </fieldset>
        <label className="md:col-span-2 xl:col-span-3">Review evidence<input name="notes" minLength={5} required placeholder="What you checked, and where" className={inputClass} /></label>
        <div className="flex items-end gap-3"><Button disabled={busy}>{busy ? "Saving…" : "Save"}</Button>{saved && <span role="status" className="pb-3 text-success-ink">Saved</span>}</div>
        <div className="md:col-span-2 xl:col-span-4 empty:hidden"><InlineError message={failure} /></div>
      </form>
    </Card>
  );
}

function SkillDialog({ worker, onClose, onSaved }: { worker: Worker; onClose: () => void; onSaved: () => void }) {
  const [tier, setTier] = useState(worker.quality.assigned_tier ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function save(e: FormEvent) {
    e.preventDefault(); setBusy(true); setError(null);
    try {
      await api(`/admin/workers/${worker.id}/quality-tier`, { method: "PUT", body: JSON.stringify({ tier: tier || null }) });
      onSaved();
    } catch (err) { setError(errorMessage(err)); } finally { setBusy(false); }
  }
  return <Modal title="Skill level" subtitle={worker.name} onClose={onClose}>
    <form onSubmit={save} className="space-y-4">
      <label className="block text-sm">Level<select className={inputClass} value={tier} onChange={e => setTier(e.target.value)}>
        <option value="">Automatic · reviewed work</option>
        {QUALITY_CATEGORIES.map(c => <option key={c.value} value={c.value}>{c.label}</option>)}
      </select></label>
      <QualityBadge tier={tier || worker.quality.tier} />
      <InlineError message={error} />
      <div className="flex justify-end gap-2"><Button type="button" variant="secondary" onClick={onClose}>Cancel</Button><Button disabled={busy}>{busy ? "Saving…" : "Save"}</Button></div>
    </form>
  </Modal>;
}
