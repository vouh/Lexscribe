"use client";

import { useRef, useState, type FormEvent } from "react";
import { BookOpen, Download, Pencil } from "lucide-react";
import { useConfirm } from "@/components/ui/confirm-modal-provider";
import { DeleteSelection, toggleSelected } from "@/components/ui/delete-selection";
import { Badge, Button, Card, CardTitle, EmptyState } from "@/components/ui/primitives";
import { ErrorCard, InlineError, LoadingCard } from "@/components/ui/states";
import { resourcesApi, validateResourceFile, type ResourceNote } from "@/lib/api/resources";
import { useResource } from "@/lib/api/use-resource";
import { useCan } from "@/lib/auth/access";
import { errorMessage } from "@/lib/api/worker";

const field = "w-full rounded-btn border border-line bg-surface px-3 py-2 text-sm text-navy";
export default function AdminResourcesPage() {
  const confirm = useConfirm();
  const can = useCan();
  const [canEdit, canDelete] = [can("resources.edit"), can("resources.delete")];
  const [checked, setChecked] = useState<string[]>([]);
  const { data, error, loading, reload } = useResource(() => resourcesApi.list("admin"));
  const [audience, setAudience] = useState<"client" | "worker">("client");
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [category, setCategory] = useState("guides");
  const [link, setLink] = useState("");
  const [publish, setPublish] = useState(true);
  const [editing, setEditing] = useState<string | null>(null);
  const [sortOrder, setSortOrder] = useState(0);
  const [file, setFile] = useState<File | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  function reset() {
    setEditing(null); setTitle(""); setBody(""); setCategory("guides"); setLink(""); setPublish(true); setFile(null); setSortOrder(0);
    if (fileInput.current) fileInput.current.value = "";
  }
  function edit(note: ResourceNote) {
    setEditing(note.id); setAudience(note.audience); setTitle(note.title); setBody(note.body);
    setCategory(note.category); setLink(note.link_url ?? ""); setPublish(note.is_published); setSortOrder(note.sort_order); setFile(null); setFailure(null);
    if (fileInput.current) fileInput.current.value = "";
  }
  async function save(e: FormEvent) {
    e.preventDefault(); setBusy(true); setFailure(null);
    try {
      if (file) validateResourceFile(file);
      const input = { title: title.trim(), body: body.trim() || "Download the attached resource.", category: category.trim() || "general",
        audience, link_url: link.trim() || null, is_published: file ? false : publish, sort_order: sortOrder };
      const note = editing ? await resourcesApi.update(editing, input) : await resourcesApi.create(input);
      setEditing(note.id);
      if (file) {
        await resourcesApi.upload(note.id, file);
        await resourcesApi.update(note.id, { is_published: publish });
      }
      reset();
    } catch (e) { setFailure(errorMessage(e)); } finally { setBusy(false); reload(); }
  }
  async function act(work: () => Promise<unknown>) {
    setBusy(true); setFailure(null);
    try { await work(); } catch (e) { setFailure(errorMessage(e)); } finally { setBusy(false); reload(); }
  }
  async function remove(note: ResourceNote) {
    if (!await confirm({ title: "Delete resource?", message: `Remove “${note.title}” from the library?`, confirmLabel: "Delete", cancelLabel: "Cancel", tone: "danger" })) return;
    await act(() => resourcesApi.remove(note.id));
    if (editing === note.id) reset();
  }
  async function removeMany(ids: string[]) {
    if (!await confirm({ title: "Delete resources?", message: `Remove ${ids.length} selected resources from the library?`, confirmLabel: "Delete", tone: "danger" })) return;
    await act(async () => { await resourcesApi.removeMany(ids); setChecked([]); if (editing && ids.includes(editing)) reset(); });
  }
  const notes = data?.filter(note => note.audience === audience) ?? [];
  return <div className="space-y-4">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <p className="text-sm text-muted">Publish guides and files to the client or worker dashboard.</p>
      <select aria-label="Resource audience" value={audience} disabled={busy} onChange={e => { reset(); setAudience(e.target.value as typeof audience); }} className={field + " sm:w-auto"}>
        <option value="client">Client resources</option><option value="worker">Worker resources</option>
      </select>
    </div>
    <InlineError message={failure} />
    <div className="grid gap-6 xl:grid-cols-[1.4fr_1fr]">
      <Card><CardTitle>{audience === "client" ? "Client library" : "Worker library"}</CardTitle>
        {canDelete && <div className="mb-3"><DeleteSelection ids={notes.map(note => note.id)} selected={checked} onChange={setChecked} onDelete={ids => void removeMany(ids)} busy={busy} /></div>}
        {loading && !data ? <LoadingCard rows={3} /> : error || !data ? <ErrorCard error={error} onRetry={reload} /> : !notes.length
          ? <EmptyState icon={BookOpen} title="No resources yet" description="Add a guide, document or useful link." />
          : <ul className="divide-y divide-line-neutral">{notes.map(note => <li key={note.id} className="space-y-3 py-4">
            {canDelete && <label className="flex items-center gap-2 text-xs text-muted"><input type="checkbox" aria-label={`Select ${note.title}`} checked={checked.includes(note.id)} disabled={busy} onChange={() => setChecked(value => toggleSelected(value, note.id))} />Select</label>}
            <div className="flex items-start justify-between gap-3"><div><h2 className="font-semibold text-navy">{note.title}</h2>
              <p className="mt-1 line-clamp-2 whitespace-pre-wrap text-sm text-muted">{note.body}</p>
              <p className="mt-2 text-xs text-muted">{note.category}{note.attachment_name ? ` · ${note.attachment_name} · ${note.attachment_status}` : ""}</p></div>
              <Badge tone={note.is_published && (!note.attachment_name || note.attachment_status === "clean") ? "success" : "neutral"}>
                {note.attachment_status && note.attachment_status !== "clean" ? "Awaiting verified file" : note.is_published ? "Published" : "Draft"}
              </Badge>
            </div>
            <div className="flex flex-wrap gap-2">
              {canEdit && <><Button variant="ghost" disabled={busy} onClick={() => edit(note)}><Pencil className="size-3.5" />Edit</Button>
              <Button variant="ghost" disabled={busy || (!!note.attachment_name && note.attachment_status !== "clean")}
                onClick={() => void act(() => resourcesApi.update(note.id, { is_published: !note.is_published }))}>{note.is_published ? "Hide" : "Publish"}</Button></>}
              {canEdit && note.attachment_status === "pending" && <Button variant="ghost" disabled={busy} onClick={() => void act(() => resourcesApi.verify(note.id))}>Retry verification</Button>}
              {note.attachment_status === "clean" && <Button variant="ghost" disabled={busy} onClick={() => void act(() => resourcesApi.download("admin", note.id))}><Download className="size-3.5" />File</Button>}
              {canDelete && <Button variant="ghost" disabled={busy} onClick={() => void remove(note)}>Delete</Button>}
            </div>
          </li>)}</ul>}
      </Card>
      {canEdit && <Card><CardTitle>{editing ? "Edit resource" : "Add resource"}</CardTitle>
        <form onSubmit={save} className="space-y-3 text-sm text-navy">
          <label className="block">Title<input value={title} onChange={e => setTitle(e.target.value)} required minLength={2} maxLength={200} className={field} /></label>
          <label className="block">Description<textarea value={body} onChange={e => setBody(e.target.value)} required={!file} rows={4} className={field} /></label>
          <label className="block">Category<select value={category} onChange={e => setCategory(e.target.value)} className={field}>
            {[...new Set(["guides", "forms", "policy", "general", ...(audience === "worker" ? ["escalation", "nda"] : []), category])].map(c => <option key={c}>{c}</option>)}
          </select></label>
          <label className="block">Related link (optional)<input value={link} onChange={e => setLink(e.target.value)} className={field} placeholder="https://… or an internal page" /></label>
          <label className="block">File (optional)<input ref={fileInput} type="file" accept=".pdf,.docx,.png,.jpg,.jpeg,.webp" className="mt-1 block w-full text-sm" onChange={e => {
            const next = e.target.files?.[0] ?? null;
            try { if (next) validateResourceFile(next); setFile(next); setFailure(null); } catch (error) { setFailure(errorMessage(error)); setFile(null); e.target.value = ""; }
          }} /><span className="mt-1 block text-xs text-muted">PDF, DOCX or images · up to 10 MB</span></label>
          <label className="flex items-center gap-2"><input type="checkbox" checked={publish} onChange={e => setPublish(e.target.checked)} />Publish to {audience === "client" ? "clients" : "workers"}</label>
          <div className="flex flex-wrap gap-2"><Button disabled={busy || title.trim().length < 2 || (!body.trim() && !file)}>{busy ? "Saving…" : "Save resource"}</Button>
            {editing && <Button variant="secondary" type="button" disabled={busy} onClick={reset}>Cancel edit</Button>}</div>
        </form>
      </Card>}
    </div>
  </div>;
}
