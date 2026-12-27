"use client";

import { FormEvent, useState } from "react";
import { BookOpen } from "lucide-react";
import { useConfirm } from "@/components/ui/confirm-modal-provider";
import { Card, CardTitle, Button, Badge, EmptyState } from "@/components/ui/primitives";
import { adminApi } from "@/lib/api/admin";
import { useResource } from "@/lib/api/use-resource";
import { ErrorCard, InlineError, LoadingCard } from "@/components/ui/states";

type ResourceNote = {
  id: string;
  title: string;
  body: string;
  category: string;
  link_url: string | null;
  sort_order: number;
  is_published: boolean;
};

export default function AdminResourcesPage() {
  const confirm = useConfirm();
  const { data, error, loading, reload } = useResource(() => adminApi.resources());
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [category, setCategory] = useState("guides");
  const [linkUrl, setLinkUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  async function create(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErr(null);
    try {
      await adminApi.createResource({
        title: title.trim(),
        body: body.trim(),
        category: category.trim() || "general",
        link_url: linkUrl.trim() || null,
        is_published: true,
      });
      setTitle("");
      setBody("");
      setLinkUrl("");
      reload();
    } catch {
      setErr("Could not create resource.");
    } finally {
      setBusy(false);
    }
  }

  async function togglePublished(note: ResourceNote) {
    try {
      await adminApi.updateResource(note.id, { is_published: !note.is_published });
      reload();
    } catch {
      setErr("Could not update resource.");
    }
  }

  async function remove(note: ResourceNote) {
    const ok = await confirm({
      title: "Delete resource?",
      message: `Delete “${note.title}”? This cannot be undone.`,
      confirmLabel: "Delete",
      cancelLabel: "Cancel",
      tone: "danger",
    });
    if (!ok) return;
    try {
      await adminApi.deleteResource(note.id);
      reload();
    } catch {
      setErr("Could not delete resource.");
    }
  }

  return (
    <>
      <div className="grid gap-6 xl:grid-cols-[1.4fr_1fr]">
        <Card>
          <CardTitle>Library</CardTitle>
          {loading && !data ? (
            <LoadingCard rows={3} />
          ) : error || !data ? (
            <ErrorCard error={error} onRetry={reload} />
          ) : data.length === 0 ? (
            <EmptyState
              icon={BookOpen}
              title="No notes yet"
              description="Add a guide or escalation note for workers."
            />
          ) : (
            <ul className="divide-y divide-line-neutral">
              {data.map((n: ResourceNote) => (
                <li key={n.id} className="flex flex-wrap items-start justify-between gap-3 py-4">
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold text-navy">{n.title}</p>
                    <p className="mt-1 text-xs text-muted line-clamp-2">{n.body}</p>
                    <p className="mt-2 text-xs text-muted">
                      {n.category}
                      {n.link_url ? ` · ${n.link_url}` : ""}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge tone={n.is_published ? "success" : "neutral"}>
                      {n.is_published ? "Published" : "Hidden"}
                    </Badge>
                    <Button type="button" variant="ghost" onClick={() => togglePublished(n)}>
                      {n.is_published ? "Hide" : "Publish"}
                    </Button>
                    <Button type="button" variant="ghost" onClick={() => remove(n)}>
                      Delete
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card>
          <CardTitle>Add note</CardTitle>
          <form onSubmit={create} className="space-y-3 text-sm">
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Title"
              className="w-full rounded-btn border border-line px-3 py-2"
              required
              minLength={2}
            />
            <textarea
              value={body}
              onChange={(e) => setBody(e.target.value)}
              placeholder="Body"
              rows={5}
              className="w-full rounded-btn border border-line px-3 py-2"
              required
            />
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="w-full rounded-btn border border-line px-3 py-2"
            >
              {["guides", "escalation", "policy", "general"].map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
            <input
              value={linkUrl}
              onChange={(e) => setLinkUrl(e.target.value)}
              placeholder="Optional link (e.g. /worker/workspace)"
              className="w-full rounded-btn border border-line px-3 py-2"
            />
            <InlineError message={err} />
            <Button type="submit" disabled={busy || !title.trim() || !body.trim()}>
              {busy ? "Saving…" : "Add resource"}
            </Button>
          </form>
        </Card>
      </div>
    </>
  );
}
