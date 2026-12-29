"use client";

import { FloatingSearch } from "@/components/ui/floating-search";

import { useState, type FormEvent } from "react";
import { BookOpen, Download, Eye, Pencil, Plus, Trash2 } from "lucide-react";
import { useConfirm } from "@/components/ui/confirm-modal-provider";
import { DashboardModal } from "@/components/ui/dashboard-modal";
import { DataTable, inputClass } from "@/components/ui/data-table";
import { DeleteSelection, toggleSelected } from "@/components/ui/delete-selection";
import { Badge, Button, Card, EmptyState } from "@/components/ui/primitives";
import { ErrorCard, InlineError, LoadingCard } from "@/components/ui/states";
import { ResourceDocument } from "@/components/resources/transcript-templates";
import { opensOnPage, RESOURCE_FILE_ACCEPT, resourcesApi, TEMPLATE_CATEGORY, validateResourceFile, type ResourceNote } from "@/lib/api/resources";
import { useResource } from "@/lib/api/use-resource";
import { errorMessage } from "@/lib/api/worker";
import { useCan } from "@/lib/auth/access";

type Audience = ResourceNote["audience"];
const AUDIENCE: Record<Audience, string> = { client: "Clients", worker: "Experts", social: "Social team" };
const filterClass = "rounded-btn border border-line bg-surface px-3 py-2.5 text-sm text-navy";
const iconButton = "inline-flex rounded-btn border border-line p-2 text-navy hover:bg-cream disabled:opacity-50";

function fileKind(note: ResourceNote) {
  const mime = note.attachment_mime ?? "";
  if (!note.attachment_name) return "Text";
  if (mime.startsWith("audio/")) return "Audio";
  if (mime.startsWith("image/")) return "Image";
  return mime === "application/pdf" ? "PDF" : "Word";
}
/** Readers only get a file once it has passed the virus scan. */
const fileBlocked = (note: ResourceNote) => !!note.attachment_name && note.attachment_status !== "clean";
const statusOf = (note: ResourceNote) => note.is_published ? fileBlocked(note) ? "File not ready" : "Published" : "Draft";

export default function AdminResourcesPage() {
  const confirm = useConfirm();
  const can = useCan();
  const [canEdit, canDelete] = [can("resources.edit"), can("resources.delete")];
  const { data, error, loading, reload } = useResource(() => resourcesApi.list("admin"));
  const [search, setSearch] = useState("");
  const [audience, setAudience] = useState("");
  const [category, setCategory] = useState("");
  const [status, setStatus] = useState("");
  const [checked, setChecked] = useState<string[]>([]);
  const [reading, setReading] = useState<ResourceNote | null>(null);
  const [viewing, setViewing] = useState<string | null>(null);
  const [form, setForm] = useState<ResourceNote | "new" | null>(null);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const all = data ?? [];
  const needle = search.trim().toLowerCase();
  const notes = all.filter((note) => (!audience || note.audience === audience) && (!category || note.category === category)
    && (!status || statusOf(note) === status)
    && (!needle || `${note.title} ${note.body} ${note.category} ${note.attachment_name ?? ""}`.toLowerCase().includes(needle)));
  const open = all.find((note) => note.id === viewing);

  async function act(work: () => Promise<unknown>, done?: string) {
    setBusy(true); setFailure(null); setNotice(null);
    try { await work(); if (done) setNotice(done); } catch (cause) { setFailure(errorMessage(cause)); } finally { setBusy(false); reload(); }
  }
  async function remove(ids: string[]) {
    const one = ids.length === 1;
    if (!await confirm({
      title: one ? "Delete resource?" : `Delete ${ids.length} resources?`,
      message: `${one ? `“${all.find((note) => note.id === ids[0])?.title}”` : "The selected resources"} will be removed for everyone. This can't be undone.`,
      confirmLabel: "Delete", tone: "danger",
    })) return;
    await act(async () => { await resourcesApi.removeMany(ids); setChecked((now) => now.filter((id) => !ids.includes(id))); },
      one ? "Resource deleted." : `${ids.length} resources deleted.`);
  }

  return <div className="space-y-4">
    <div className="flex flex-wrap items-center gap-3">
      <FloatingSearch value={search} onChange={setSearch} label="Search resources" placeholder="Search resources" />
      <select aria-label="Audience" value={audience} onChange={(e) => setAudience(e.target.value)} className={filterClass}>
        <option value="">Clients and experts</option><option value="client">Clients</option><option value="worker">Experts</option><option value="social">Social team</option>
      </select>
      <select aria-label="Category" value={category} onChange={(e) => setCategory(e.target.value)} className={filterClass}>
        <option value="">All categories</option>{[...new Set(all.map((note) => note.category))].sort().map((name) => <option key={name}>{name}</option>)}
      </select>
      <select aria-label="Status" value={status} onChange={(e) => setStatus(e.target.value)} className={filterClass}>
        <option value="">All statuses</option>{["Published", "Draft", "File not ready"].map((name) => <option key={name}>{name}</option>)}
      </select>
      {canEdit && <Button onClick={() => { setFailure(null); setNotice(null); setForm("new"); }}><Plus className="size-4" aria-hidden />Add resource</Button>}
    </div>
    {!open && <InlineError message={failure} />}
    {notice && <p role="status" className="rounded-btn bg-success-tint px-4 py-3 text-sm text-success-ink">{notice}</p>}
    {loading && !data ? <LoadingCard rows={5} /> : error || !data ? <ErrorCard error={error} onRetry={reload} /> : <Card>
      {!notes.length ? <EmptyState icon={BookOpen} title={all.length ? "No resources match your filters" : "No resources yet"} description="" /> : <>
        {canDelete && <div className="mb-4"><DeleteSelection ids={notes.map((note) => note.id)} selected={checked} onChange={setChecked} onDelete={(ids) => void remove(ids)} busy={busy} /></div>}
        <DataTable headers={[...(canDelete ? ["Select"] : []), "Title", "For", "Category", "Type", "Status", "Actions"]} minWidth={820}>
          {notes.map((note) => <tr key={note.id}>
            {canDelete && <td><input type="checkbox" aria-label={`Select ${note.title}`} checked={checked.includes(note.id)} disabled={busy} onChange={() => setChecked((now) => toggleSelected(now, note.id))} /></td>}
            <td className="font-semibold">{note.title}</td>
            <td>{AUDIENCE[note.audience]}</td>
            <td className="capitalize">{note.category}</td>
            <td>{fileKind(note)}</td>
            <td><Badge tone={statusOf(note) === "Published" ? "success" : "neutral"}>{statusOf(note)}</Badge></td>
            <td><div className="flex gap-2">
              <button type="button" title="View" aria-label={`View ${note.title}`} onClick={() => { setFailure(null); setViewing(note.id); }} className={iconButton}><Eye className="size-4" aria-hidden /></button>
              {canEdit && <button type="button" title="Edit" aria-label={`Edit ${note.title}`} disabled={busy} onClick={() => { setFailure(null); setNotice(null); setForm(note); }} className={iconButton}><Pencil className="size-4" aria-hidden /></button>}
              {canDelete && <button type="button" title="Delete" aria-label={`Delete ${note.title}`} disabled={busy} onClick={() => void remove([note.id])} className={iconButton}><Trash2 className="size-4" aria-hidden /></button>}
            </div></td>
          </tr>)}
        </DataTable></>}
    </Card>}

    {open && <DashboardModal title={open.title} onClose={() => setViewing(null)}>
      <div className="space-y-4 text-sm">
        <p className="text-muted">{AUDIENCE[open.audience]} · <span className="capitalize">{open.category}</span> · {statusOf(open)}</p>
        <p className="whitespace-pre-wrap break-words leading-relaxed">{open.body}</p>
        {open.link_url && <p className="break-all">Related link: <a href={open.link_url} target="_blank" rel="noopener noreferrer" className="font-semibold text-violet hover:underline">{open.link_url}</a></p>}
        {open.attachment_name && <p className="break-words text-muted">File: {open.attachment_name}{open.attachment_status === "infected" ? " (failed the virus scan, so nobody can open it)" : fileBlocked(open) ? " (not checked for viruses yet)" : ""}</p>}
        <InlineError message={failure} />
        <div className="flex flex-wrap gap-2">
          {opensOnPage(open) && <Button variant="secondary" onClick={() => setReading(open)}><Eye className="size-4" aria-hidden />Open file</Button>}
          {open.attachment_status === "clean" && <Button variant="secondary" disabled={busy} onClick={() => void act(() => resourcesApi.download("admin", open.id))}><Download className="size-4" aria-hidden />Download file</Button>}
          {canEdit && open.attachment_status === "pending" && <Button variant="secondary" disabled={busy} onClick={() => void act(() => resourcesApi.verify(open.id))}>Check file again</Button>}
          {canEdit && <Button disabled={busy} onClick={() => { setViewing(null); setFailure(null); setNotice(null); setForm(open); }}><Pencil className="size-4" aria-hidden />Edit</Button>}
        </div>
      </div>
    </DashboardModal>}
    {reading && <ResourceDocument audience="admin" note={reading} onClose={() => setReading(null)} />}
    {form && <ResourceForm all={all} note={form === "new" ? null : form} audience={(audience || "client") as Audience} onChanged={reload} onClose={() => setForm(null)}
      onSaved={(message) => { setForm(null); setNotice(message); reload(); }} />}
  </div>;
}

function ResourceForm({ all, note, audience: startAudience, onClose, onSaved, onChanged }: {
  all: ResourceNote[]; note: ResourceNote | null; audience: Audience; onClose: () => void; onSaved: (message: string) => void; onChanged: () => void;
}) {
  // Set once a new resource is stored, so trying a failed upload again doesn't add it twice.
  const [saved, setSaved] = useState(note);
  const [audience, setAudience] = useState<Audience>(note?.audience ?? startAudience);
  const [title, setTitle] = useState(note?.title ?? "");
  const [body, setBody] = useState(note?.body ?? "");
  const [category, setCategory] = useState(note?.category ?? "");
  const [link, setLink] = useState(note?.link_url ?? "");
  const [requiresAck,setRequiresAck]=useState(note?.requires_acknowledgement??false);
  const [publish, setPublish] = useState(note?.is_published ?? true);
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  const template = category.trim().toLowerCase() === TEMPLATE_CATEGORY;
  const [card, ...about] = body.split("\n");

  async function save(event: FormEvent) {
    event.preventDefault(); setBusy(true); setFailure(null);
    try {
      const input = { title: title.trim(), body: body.trim() || (template ? "Other templates" : "Download the attached file."), category: category.trim().toLowerCase(), audience, link_url: link.trim() || null,
        // A new resource stays a draft until its file has arrived and been checked.
        requires_acknowledgement: requiresAck, is_published: file ? publish && !!saved?.is_published : publish, sort_order: saved?.sort_order ?? 0 };
      const stored = saved ? await resourcesApi.update(saved.id, input) : await resourcesApi.create(input);
      setSaved(stored);
      if (file) {
        await resourcesApi.upload(stored.id, file);
        if (stored.is_published !== publish) await resourcesApi.update(stored.id, { is_published: publish });
      }
      onSaved(note ? "Changes saved." : publish ? "Resource published." : "Draft saved.");
    } catch (cause) { setFailure(errorMessage(cause)); setBusy(false); onChanged(); }
  }

  const categories = [...new Set(all.map((item) => item.category))].sort();
  const cards = [...new Set(all.filter((item) => item.category === TEMPLATE_CATEGORY).map((item) => item.body.split("\n")[0]))];
  return <DashboardModal title={note ? "Edit resource" : "Add resource"} onClose={() => { if (!busy) onClose(); }}>
    <form onSubmit={save} className="space-y-4 text-sm">
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="block">For<select value={audience} onChange={(e) => setAudience(e.target.value as Audience)} className={inputClass}><option value="client">Clients</option><option value="worker">Experts</option><option value="social">Social team</option></select></label>
        <label className="block">Category<input list="resource-categories" value={category} onChange={(e) => setCategory(e.target.value)} required maxLength={64} placeholder="Choose or type a new one" className={inputClass} /><datalist id="resource-categories">{categories.map((name) => <option key={name} value={name} />)}</datalist></label>
      </div>
      <label className="block">Title<input value={title} onChange={(e) => setTitle(e.target.value)} required minLength={2} maxLength={200} className={inputClass} /></label>
      {template ? <div className="grid gap-4 sm:grid-cols-2">
        <label className="block">Card<input list="template-cards" value={card} onChange={(e) => setBody([e.target.value, ...about].join("\n"))} required maxLength={200} placeholder="Deposition" className={inputClass} /><datalist id="template-cards">{cards.map((name) => <option key={name} value={name} />)}</datalist></label>
        <label className="block">Card subtitle (optional)<input value={about.join(" ")} onChange={(e) => setBody(e.target.value ? `${card}\n${e.target.value}` : card)} maxLength={300} className={inputClass} /></label>
      </div> : <label className="block">Text<textarea value={body} onChange={(e) => setBody(e.target.value)} required={!file} rows={9} className={inputClass} /></label>}
      <label className="block">File (optional)<input type="file" accept={RESOURCE_FILE_ACCEPT} disabled={busy} className="mt-1 block w-full text-sm" onChange={(e) => {
        const next = e.target.files?.[0] ?? null;
        try { if (next) validateResourceFile(next); setFile(next); setFailure(null); } catch (cause) { setFailure(errorMessage(cause)); setFile(null); e.target.value = ""; }
      }} /><span className="mt-1 block text-xs text-muted">{saved?.attachment_name ? `Current file: ${saved.attachment_name}. Choosing another replaces it. ` : ""}Word, PDF or image up to 10 MB, audio up to 50 MB</span></label>
      <label className="block">Related link (optional)<input value={link} onChange={(e) => setLink(e.target.value)} maxLength={500} className={inputClass} placeholder="https://… or an internal page" /></label>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={requiresAck} onChange={e=>setRequiresAck(e.target.checked)}/>Require acknowledgement</label>
        <label className="flex items-center gap-2"><input type="checkbox" checked={publish} onChange={(e) => setPublish(e.target.checked)} />Show this to {audience === "client" ? "clients" : "experts"}</label>
      <InlineError message={failure} />
      <div className="flex flex-wrap justify-end gap-2">
        <Button type="button" variant="secondary" disabled={busy} onClick={onClose}>Cancel</Button>
        <Button disabled={busy || !category.trim() || title.trim().length < 2 || (!body.trim() && !file)}>{busy ? file ? "Uploading…" : "Saving…" : "Save"}</Button>
      </div>
    </form>
  </DashboardModal>;
}
