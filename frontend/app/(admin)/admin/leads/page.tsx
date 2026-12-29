"use client";

import { useSearchParams } from "next/navigation";
import { useState, type FormEvent } from "react";
import { CalendarClock, Eye, Users } from "lucide-react";
import { api } from "@/lib/api/client";
import { useResource } from "@/lib/api/use-resource";
import { useCan } from "@/lib/auth/access";
import { errorMessage } from "@/lib/api/worker";
import { Button, Card, EmptyState } from "@/components/ui/primitives";
import { DashboardModal } from "@/components/ui/dashboard-modal";
import { DataTable, inputClass } from "@/components/ui/data-table";
import { FloatingSearch } from "@/components/ui/floating-search";
import { ErrorCard, InlineError, LoadingCard } from "@/components/ui/states";

type Lead = {
  id: string; name: string; email: string | null; company: string | null; phone: string | null; stage: string; notes: string;
  channel: string; campaign: string | null; owner_id: string; opted_out: boolean; commercial_status: string | null;
  followups?: { id: string; note: string; due_at: string; status: string }[]; timeline?: { id: string; kind: string; at: string }[];
};
type Due = { id: string; lead_id: string; lead: string; owner_id: string; note: string; due_at: string };
type Person = { id: string; name: string; role: string };

const stages = ["spotted", "contacted", "qualified", "quoted", "won", "nurture", "lost"];
const words = (value: string) => { const text = value.replaceAll("_", " "); return text[0].toUpperCase() + text.slice(1); };
const when = (value: string) => new Date(value).toLocaleString([], { dateStyle: "medium", timeStyle: "short" });
const send = (path: string, method: string, body?: unknown) => api<Lead>(`/admin/leads${path}`, { method, body: body === undefined ? undefined : JSON.stringify(body) });
/** Empty boxes are saved as "nothing", not as empty text. */
const fields = (form: HTMLFormElement) => Object.fromEntries([...new FormData(form)].map(([key, value]) => [key, String(value).trim() || (key === "notes" ? "" : null)]));

export default function LeadsPage() {
  const can = useCan();
  const only = useSearchParams().get("ids")?.split(",");
  const { data, error, loading, reload } = useResource(() => api<Lead[]>("/admin/leads"));
  const queue = useResource(() => api<Due[]>("/admin/leads/followups"));
  const people = useResource(() => can("leads.manage") ? api<Person[]>("/admin/operations-people") : Promise.resolve([]));
  const [view, setView] = useState<"leads" | "followups">("leads");
  const [q, search] = useState(""), [stage, setStage] = useState("");
  const [failure, fail] = useState<string | null>(null);
  const [adding, setAdding] = useState(false), [openId, setOpenId] = useState<string | null>(null);
  // Fixed when the page opens, so a row does not change colour while someone is reading it.
  const [now] = useState(() => Date.now());

  function changed() { reload(); queue.reload(); }
  async function finish(item: Due) {
    fail(null);
    try { await send(`/${item.lead_id}/followups/${item.id}/done`, "POST"); changed(); } catch (e) { fail(errorMessage(e)); }
  }
  if (loading && !data) return <LoadingCard rows={4} />;
  if (error || !data) return <ErrorCard error={error} onRetry={reload} />;

  const text = q.toLowerCase();
  const rows = data.filter((lead) => (!only || only.includes(lead.id)) && (!stage || lead.stage === stage)
    && `${lead.name} ${lead.email ?? ""} ${lead.company ?? ""}`.toLowerCase().includes(text));
  const due = (queue.data ?? []).filter((item) => `${item.lead} ${item.note}`.toLowerCase().includes(text));
  const eye = (id: string, name: string) => <button type="button" aria-label={`Open ${name}`} onClick={() => setOpenId(id)} className="rounded-btn p-2 text-violet hover:bg-cream"><Eye className="size-4" aria-hidden /></button>;

  return <div className="space-y-4">
    <div className="flex flex-wrap items-center gap-3">
      <div className="flex gap-1 rounded-xl border border-line bg-surface p-1">
        <Button variant={view === "leads" ? "primary" : "secondary"} onClick={() => setView("leads")}>Leads</Button>
        <Button variant={view === "followups" ? "primary" : "secondary"} onClick={() => setView("followups")}>Follow-ups{queue.data?.length ? ` · ${queue.data.length}` : ""}</Button>
      </div>
      <FloatingSearch value={q} onChange={search} placeholder="Search leads" />
      {view === "leads" && <select aria-label="Lead stage" value={stage} onChange={(e) => setStage(e.target.value)} className={`${inputClass} mt-0! w-auto!`}>
        <option value="">All stages</option>{stages.map((s) => <option key={s} value={s}>{words(s)}</option>)}
      </select>}
      {can("leads.edit") && <Button className="ml-auto" onClick={() => setAdding(true)}>Add lead</Button>}
    </div>
    <InlineError message={failure} />
    {view === "leads"
      ? <Card>{rows.length ? <DataTable headers={["Lead", "Channel", "Stage", "Order status", ""]}>{rows.map((lead) => <tr key={lead.id}>
          <td>{lead.name}<span className="block text-xs text-muted">{lead.email ?? lead.phone}</span></td><td>{lead.channel}</td>
          <td>{lead.opted_out ? "Opted out" : words(lead.stage)}</td><td>{lead.commercial_status ? words(lead.commercial_status) : "—"}</td>
          <td className="text-right">{eye(lead.id, lead.name)}</td>
        </tr>)}</DataTable> : <EmptyState icon={Users} title="No leads" description="" />}</Card>
      : <Card><InlineError message={queue.error ? errorMessage(queue.error) : null} />{due.length ? <DataTable headers={["Lead", "Follow-up", "Due", ""]}>{due.map((item) => <tr key={item.id}>
          <td>{item.lead}</td><td>{item.note}</td>
          <td className={new Date(item.due_at).getTime() < now ? "font-semibold text-error" : ""}>{when(item.due_at)}</td>
          <td><div className="flex items-center justify-end gap-1">{can("leads.edit") && <Button variant="secondary" onClick={() => void finish(item)}>Done</Button>}{eye(item.lead_id, item.lead)}</div></td>
        </tr>)}</DataTable> : <EmptyState icon={CalendarClock} title="No follow-ups due" description="" />}</Card>}
    {adding && <DashboardModal title="Add lead" onClose={() => setAdding(false)}><LeadForm submit="Save lead" onSave={async (body) => { await send("", "POST", { ...body, channel: body.channel ?? "direct" }); setAdding(false); changed(); }} /></DashboardModal>}
    {openId && <LeadDetails key={openId} id={openId} people={people.data ?? []} onChanged={changed} onClose={() => setOpenId(null)} />}
  </div>;
}

function LeadForm({ lead, people, submit, onSave }: { lead?: Lead; people?: Person[]; submit: string; onSave: (body: Record<string, string | null>) => Promise<void> }) {
  const [busy, setBusy] = useState(false), [failure, fail] = useState<string | null>(null);
  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const body = fields(e.currentTarget);
    setBusy(true); fail(null);
    try { await onSave(body); } catch (e) { fail(errorMessage(e)); } finally { setBusy(false); }
  }
  const box = (name: "name" | "email" | "phone" | "company" | "channel" | "campaign", label: string, rest: object = {}) =>
    <label className="text-xs">{label}<input name={name} defaultValue={lead?.[name] ?? (name === "channel" ? "direct" : "")} className={inputClass} {...rest} /></label>;
  return <form onSubmit={save} className="grid gap-3 sm:grid-cols-3">
    {box("name", "Name", { required: true })}{box("email", "Email", { type: "email" })}{box("phone", "Phone")}
    {box("company", "Company")}{box("channel", "Channel", { required: true })}{box("campaign", "Campaign")}
    {!!people?.length && lead && <label className="text-xs">Owner<select name="owner_id" defaultValue={lead.owner_id} className={inputClass}>
      {!people.some((p) => p.id === lead.owner_id) && <option value={lead.owner_id}>Current owner</option>}
      {people.filter((p) => ["admin", "super_admin"].includes(p.role) || p.id === lead.owner_id).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
    </select></label>}
    <label className="text-xs sm:col-span-3">Notes<textarea name="notes" rows={3} defaultValue={lead?.notes} className={inputClass} /></label>
    <div className="sm:col-span-3"><InlineError message={failure} /><Button disabled={busy}>{busy ? "Saving…" : submit}</Button></div>
  </form>;
}

function LeadDetails({ id, people, onChanged, onClose }: { id: string; people: Person[]; onChanged: () => void; onClose: () => void }) {
  const can = useCan();
  const edit = can("leads.edit");
  const lead = useResource(() => api<Lead>(`/admin/leads/${id}`), [id]);
  const same = useResource(() => can("leads.manage") ? api<Lead[]>(`/admin/leads/${id}/duplicates`) : Promise.resolve([]), [id]);
  const [busy, setBusy] = useState(false), [failure, fail] = useState<string | null>(null), [link, setLink] = useState("");
  async function run(action: () => Promise<unknown>) {
    setBusy(true); fail(null);
    try { await action(); lead.reload(); same.reload(); onChanged(); } catch (e) { fail(errorMessage(e)); } finally { setBusy(false); }
  }
  const row = lead.data;
  return <DashboardModal title={row?.name ?? "Lead"} onClose={onClose}>
    {!row ? lead.error ? <ErrorCard error={lead.error} onRetry={lead.reload} /> : <LoadingCard rows={3} /> : <div className="space-y-5">
      <InlineError message={failure} />
      <div className="flex flex-wrap items-center gap-3">
        <select aria-label="Stage" disabled={!edit || busy} value={row.stage} onChange={(e) => void run(() => send(`/${id}`, "PATCH", { stage: e.target.value }))} className={`${inputClass} mt-0! w-auto!`}>
          {/* A lead becomes won on its first payment, never by hand. */}
          {stages.map((s) => <option key={s} value={s} disabled={s === "won" && row.stage !== "won"}>{words(s)}</option>)}
        </select>
        {edit && <><Button variant="secondary" disabled={busy} onClick={() => void run(() => send(`/${id}`, "PATCH", { opted_out: !row.opted_out }))}>{row.opted_out ? "Remove opt-out" : "Opt out"}</Button>
          <Button disabled={busy || row.opted_out} onClick={() => void run(async () => setLink((await api<{ url: string }>(`/admin/leads/${id}/intake-link`, { method: "POST" })).url))}>Create sign-up link</Button></>}
      </div>
      {link && <input readOnly aria-label="Sign-up link" value={link} onFocus={(e) => e.target.select()} className={inputClass} />}
      {edit ? <LeadForm key={JSON.stringify([row.name, row.email, row.phone, row.company, row.channel, row.campaign, row.owner_id, row.notes])} lead={row} people={people} submit="Save changes" onSave={async (body) => { await send(`/${id}`, "PATCH", body); lead.reload(); same.reload(); onChanged(); }} />
        : <p className="whitespace-pre-wrap text-sm">{row.notes}</p>}
      {!!same.data?.length && <section><h3 className="text-sm font-semibold">Possible duplicates</h3>{same.data.map((other) => <div key={other.id} className="mt-2 flex items-center justify-between gap-3 text-sm">
        <span>{other.name}<span className="ml-2 text-muted">{other.email ?? other.phone ?? other.company}</span></span>
        <Button variant="secondary" disabled={busy} onClick={() => void run(() => send(`/${other.id}/merge`, "POST", { target_id: id }))}>Merge into this lead</Button>
      </div>)}</section>}
      <section><h3 className="text-sm font-semibold">Follow-ups</h3>
        {edit && !row.opted_out && <form className="mt-2 flex flex-wrap items-end gap-2" onSubmit={(e) => {
          e.preventDefault(); const form = e.currentTarget, f = new FormData(form);
          void run(async () => { await send(`/${id}/followups`, "POST", { note: f.get("note"), due_at: new Date(String(f.get("due_at"))).toISOString() }); form.reset(); });
        }}><input aria-label="Follow-up" name="note" required placeholder="What to do" className={`${inputClass} mt-0! flex-1`} /><input aria-label="Due" name="due_at" required type="datetime-local" className={`${inputClass} mt-0! w-auto!`} /><Button disabled={busy}>Add</Button></form>}
        {row.followups?.map((item) => <div key={item.id} className="flex items-center justify-between gap-3 border-b border-line py-2 text-sm"><span>{item.note}<span className="ml-2 text-muted">{when(item.due_at)}</span></span>
          {item.status === "pending" && edit ? <Button variant="secondary" disabled={busy} onClick={() => void run(() => send(`/${id}/followups/${item.id}/done`, "POST"))}>Done</Button> : <span className="text-xs text-muted">{words(item.status)}</span>}</div>)}
      </section>
      <section><h3 className="text-sm font-semibold">Timeline</h3>{row.timeline?.map((item) => <p key={item.id} className="mt-1 flex justify-between gap-3 text-xs"><span>{words(item.kind)}</span><span className="text-muted">{when(item.at)}</span></p>)}</section>
    </div>}
  </DashboardModal>;
}
