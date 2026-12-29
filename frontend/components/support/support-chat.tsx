"use client";

import { FloatingSearch } from "@/components/ui/floating-search";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { ArrowLeft, MessageCircle, Plus, Send, Trash2 } from "lucide-react";
import { useConfirm } from "@/components/ui/confirm-modal-provider";
import { DeleteSelection, toggleSelected } from "@/components/ui/delete-selection";
import { useSearchParams } from "next/navigation";
import { supportApi, type SupportAudience, type SupportMessage } from "@/lib/api/support";
import { adminApi } from "@/lib/api/admin";
import { useResource } from "@/lib/api/use-resource";
import { useCan } from "@/lib/auth/access";
import { Button } from "@/components/ui/primitives";
import { ErrorCard, InlineError, LoadingCard } from "@/components/ui/states";
import { dateTime, words } from "@/lib/order-labels";
import { errorMessage } from "@/lib/api/worker";
import { useSiteMonth } from "@/lib/site-month";

function useChatPolling(reload: () => void) {
  const reloadRef = useRef(reload);
  useEffect(() => { reloadRef.current = reload; });
  useEffect(() => {
    const refresh = () => { if (document.visibilityState === "visible") reloadRef.current(); };
    const interval = setInterval(refresh, 5000);
    document.addEventListener("visibilitychange", refresh);
    return () => { clearInterval(interval); document.removeEventListener("visibilitychange", refresh); };
  }, []);
}

export function MemberSupport({ audience }: { audience: SupportAudience }) {
  const { historical } = useSiteMonth();
  const { data, loading, error, reload } = useResource(() => historical ? supportApi.own(audience) : supportApi.open(undefined, audience), [audience, String(historical)]);
  if (loading) return <LoadingCard rows={5} />;
  if (error) return <ErrorCard error={error} onRetry={reload} />;
  if (!data) return <p className="py-10 text-center text-sm text-muted">No conversation recorded in this month.</p>;
  return <div className="h-[calc(100dvh-12rem)] min-h-[420px]"><Conversation key={`${audience}:${data.id}`} threadId={data.id} audience={audience} /></div>;
}

export function AdminSupport() {
  const confirm = useConfirm();
  const [checked, setChecked] = useState<string[]>([]);
  const [deleting, setDeleting] = useState(false);
  const can = useCan();
  const activeId = useSearchParams().get("conversation");
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(0);
  const [starting, setStarting] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const { data, error, loading, reload } = useResource(() => supportApi.inbox(query, page), [query, page]);
  useChatPolling(reload);

  // Only the address changes, so choosing a chat never asks the site for the page again.
  function select(id: string | null) {
    window.history.replaceState(null, "", id ? `/admin/support?conversation=${encodeURIComponent(id)}` : "/admin/support");
  }
  async function removeThreads(ids: string[]) {
    if (!await confirm({ title: "Delete conversations for me?", message: "Remove the current messages from your view. Other participants keep their copies. New messages will appear normally.", confirmLabel: "Delete for me", tone: "danger" })) return;
    setDeleting(true); setFailure(null);
    try { await supportApi.clearConversations(ids); setChecked([]); if (activeId && ids.includes(activeId)) select(null); reload(); }
    catch (cause) { setFailure(errorMessage(cause)); }
    finally { setDeleting(false); }
  }

  return <div className="grid h-[calc(100dvh-12rem)] min-h-[450px] overflow-hidden rounded-card border border-line bg-surface md:grid-cols-[300px_minmax(0,1fr)]">
    <aside className={`${activeId ? "hidden md:flex" : "flex"} min-h-0 flex-col border-r border-line`}>
      <div className="flex items-center justify-between border-b border-line px-4 py-3">
        <span className="text-sm font-semibold text-navy">Conversations</span>
        {can("support.edit") && <button type="button" aria-label="Start a support conversation" onClick={() => setStarting((value) => !value)}
          className="rounded-btn p-2 text-navy hover:bg-cream"><Plus className="size-4" /></button>}
      </div>
      {starting && <NewConversation onOpen={(id) => { select(id); setStarting(false); reload(); }} />}
      <div className="m-3"><FloatingSearch value={query} onChange={setQuery} label="Search conversations" placeholder="Search people" /></div>
      <InlineError message={failure} />
      {can("support.delete") && <div className="px-3 pb-2"><DeleteSelection ids={data?.items.map(item => item.id) ?? []} selected={checked} onChange={setChecked} onDelete={ids => void removeThreads(ids)} busy={deleting} /></div>}
      <div className="min-h-0 flex-1 overflow-y-auto">
        {error ? <button type="button" onClick={() => { setFailure(null); reload(); }} className="p-4 text-sm text-error">Could not load conversations. Try again.</button>
          : !data ? <p className="p-4 text-sm text-muted">Loading...</p>
          : !data.items.length ? <p className="p-4 text-sm text-muted">No conversations yet.</p>
          : data.items.map((thread) => <div key={thread.id} className="flex items-center border-b border-line/50 px-2">
            {can("support.delete") && <input type="checkbox" aria-label={`Select conversation with ${thread.name}`} checked={checked.includes(thread.id)} disabled={deleting} onChange={() => setChecked(value => toggleSelected(value, thread.id))} />}
            <button type="button" onClick={() => select(thread.id)}
            aria-current={thread.id === activeId ? "true" : undefined}
            className={`flex min-w-0 flex-1 items-center gap-3 px-3 py-3 text-left hover:bg-cream ${thread.id === activeId ? "bg-cream" : ""}`}>
            <span className="grid size-9 shrink-0 place-items-center rounded-full bg-navy text-xs font-semibold text-white">{thread.name.slice(0, 2).toUpperCase()}</span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-semibold text-navy">{thread.name}</span>
              <span className="block text-[10px] uppercase tracking-wide text-muted">{words(thread.role)}</span>
              <span className="block truncate text-xs text-muted">{thread.last_message || "Start a conversation"}</span>
            </span>
            {!!thread.unread && <span className="rounded-full bg-success px-1.5 py-0.5 text-[10px] font-bold text-white">{thread.unread}</span>}
          </button>{can("support.delete") && <button type="button" aria-label={`Delete conversation with ${thread.name} for me`} disabled={deleting} onClick={() => void removeThreads([thread.id])} className="p-1 text-muted hover:text-error"><Trash2 className="size-3.5" /></button>}</div>)}
      </div>
      {(page > 0 || data?.has_more) && <div className="flex justify-between border-t border-line p-3 text-xs text-navy">
        <button type="button" disabled={!page || loading} onClick={() => setPage((value) => value - 1)}>Previous</button>
        <button type="button" disabled={!data?.has_more || loading} onClick={() => setPage((value) => value + 1)}>Next</button>
      </div>}
    </aside>
    <main className={`${activeId ? "flex" : "hidden md:flex"} min-h-0 min-w-0 flex-col`}>
      {activeId ? <Conversation key={activeId} threadId={activeId} admin onSent={reload}
        onBack={() => select(null)} />
        : <div className="flex flex-1 flex-col items-center justify-center gap-3 text-muted"><MessageCircle className="size-8" /><p className="text-sm">Select a conversation</p></div>}
    </main>
  </div>;
}

function NewConversation({ onOpen }: { onOpen: (id: string) => void }) {
  const { data, error, reload } = useResource(adminApi.users);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  return <div className="border-b border-line p-3">
    {error ? <button type="button" className="text-xs text-error" onClick={reload}>Retry loading people</button>
      : <select aria-label="Choose a client or expert" value="" disabled={busy || !data}
        className="w-full rounded-btn border border-line bg-surface p-2 text-sm text-navy"
        onChange={async (event) => {
          const id = event.target.value;
          if (!id) return;
          setBusy(true); setFailure(null);
          try { onOpen((await supportApi.open(id)).id); }
          catch (cause) { setFailure(errorMessage(cause)); }
          finally { setBusy(false); }
        }}>
        <option value="">{busy ? "Opening..." : "Choose a client or expert"}</option>
        {data?.filter((user) => user.status === "active" && !["admin", "super_admin"].includes(user.role)).map((user) =>
          <option key={user.id} value={user.id}>{user.full_name} · {words(user.role)}</option>)}
      </select>}
    <InlineError message={failure} />
  </div>;
}

function Conversation({ threadId, admin = false, audience, onBack, onSent }: {
  threadId: string; admin?: boolean; audience?: SupportAudience; onBack?: () => void; onSent?: () => void;
}) {
  const confirm = useConfirm();
  const [checked, setChecked] = useState<string[]>([]);
  const { data, error, loading, reload } = useResource(() => supportApi.conversation(threadId, undefined, { admin, audience }), [threadId, admin ? "admin" : audience ?? ""]);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const [older, setOlder] = useState<SupportMessage[]>([]);
  const [hasEarlier, setHasEarlier] = useState<boolean | null>(null);
  const [loadingEarlier, setLoadingEarlier] = useState(false);
  const can = useCan();
  const { historical } = useSiteMonth();
  const [canReply, canDelete] = [!historical && (!admin || can("support.edit")), !historical && (!admin || can("support.delete"))];
  const requestRef = useRef<{ body: string; id: string } | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  useChatPolling(reload);
  const latestId = data?.messages.at(-1)?.id;

  useEffect(() => {
    if (!latestId || historical) return;
    const markRead = () => {
      if (document.visibilityState === "visible") void supportApi.read(threadId, latestId, { admin, audience }).catch(() => {});
    };
    markRead();
    document.addEventListener("visibilitychange", markRead);
    const container = scrollRef.current;
    if (container) container.scrollTop = container.scrollHeight;
    return () => document.removeEventListener("visibilitychange", markRead);
  }, [latestId, threadId, admin, audience, historical]);

  async function send(event: FormEvent) {
    event.preventDefault();
    const body = draft.trim();
    if (!body || busy) return;
    if (requestRef.current?.body !== body) requestRef.current = { body, id: crypto.randomUUID() };
    setBusy(true); setFailure(null);
    try {
      await supportApi.send(threadId, body, requestRef.current.id, { admin, audience });
      setDraft(""); requestRef.current = null;
      reload(); onSent?.();
    } catch (cause) { setFailure(errorMessage(cause)); }
    finally { setBusy(false); }
  }
  async function remove(ids?: string[]) {
    if (!await confirm({ title: ids ? "Delete messages for me?" : "Clear conversation for me?", message: "This removes messages from your view only. Other participants keep their copies.", confirmLabel: "Delete for me", tone: "danger" })) return;
    setBusy(true); setFailure(null);
    try {
      if (ids) await supportApi.deleteMessages(threadId, ids, { admin, audience });
      else await supportApi.clear(threadId, { admin, audience });
      setOlder([]); setHasEarlier(null); setChecked([]); reload(); onSent?.();
    } catch (cause) { setFailure(errorMessage(cause)); }
    finally { setBusy(false); }
  }

  if (loading && !data) return <LoadingCard rows={5} />;
  if (error && !data) return <ErrorCard error={error} onRetry={reload} />;
  const seen = new Set<string>();
  const messages = [...older, ...(data?.messages ?? [])].filter((message) => {
    if (seen.has(message.id)) return false;
    seen.add(message.id); return true;
  });
  return <section className="flex h-full min-h-0 flex-col overflow-hidden rounded-card border border-line bg-surface">
    <header className="flex items-center gap-3 border-b border-line px-4 py-3">
      {onBack && <button type="button" aria-label="Back to conversations" onClick={onBack} className="p-1 text-navy md:hidden"><ArrowLeft className="size-4" /></button>}
      <MessageCircle className="size-5 text-success" />
      <div className="min-w-0"><h2 className="truncate text-sm font-semibold text-navy">{admin ? data?.thread.name : "LexScribe team"}</h2>
        {admin && <p className="truncate text-xs text-muted">{data?.thread.email} · {words(data?.thread.role ?? "")}</p>}</div>
      {canDelete && <button type="button" disabled={busy || !messages.length} onClick={() => void remove()} className="ml-auto flex items-center gap-1 p-2 text-xs text-muted hover:text-error"><Trash2 className="size-3.5" />Clear chat</button>}
    </header>
    {canDelete && !!messages.length && <div className="border-b border-line px-4 py-2"><DeleteSelection ids={messages.map(message => message.id)} selected={checked} onChange={setChecked} onDelete={ids => void remove(ids)} busy={busy} /></div>}
    <div ref={scrollRef} role="log" aria-label="Support messages" aria-live="polite" className="min-h-0 flex-1 space-y-3 overflow-y-auto bg-cream/60 p-4">
      {(hasEarlier ?? data?.has_more) && <div className="text-center"><button type="button" disabled={loadingEarlier}
        className="rounded-full border border-line bg-surface px-3 py-1 text-xs text-navy" onClick={async () => {
          setLoadingEarlier(true); setFailure(null);
          try {
            const result = await supportApi.conversation(threadId, messages[0].id, { admin, audience });
            setOlder((current) => [...result.messages, ...current]); setHasEarlier(result.has_more);
          } catch (cause) { setFailure(errorMessage(cause)); }
          finally { setLoadingEarlier(false); }
        }}>{loadingEarlier ? "Loading..." : "Earlier messages"}</button></div>}
      {!messages.length && <p className="py-8 text-center text-sm text-muted">Send a message to start the conversation.</p>}
      {messages.map((message) => {
        const mine = admin ? message.from_support : !message.from_support;
        return <div key={message.id} className={`flex ${mine ? "justify-end" : "justify-start"}`}>
          {canDelete && <input type="checkbox" aria-label="Select message" checked={checked.includes(message.id)} disabled={busy} onChange={() => setChecked(value => toggleSelected(value, message.id))} className="mr-2 self-center" />}
          <div className={`max-w-[85%] rounded-2xl px-3 py-2 shadow-sm sm:max-w-[75%] ${mine ? "rounded-tr-sm bg-[#dcf8c6] text-[#16352a] dark:bg-[#064e3b] dark:text-white" : "rounded-tl-sm bg-surface text-navy"}`}>
            <p className="whitespace-pre-wrap break-words text-sm leading-relaxed">{message.body}</p>
            <div className="mt-1 flex items-center justify-end gap-2"><time dateTime={message.created_at} className="text-[10px] opacity-60">{dateTime(message.created_at)}</time>
              {canDelete && <button type="button" aria-label="Delete message for me" disabled={busy} onClick={() => void remove([message.id])} className="p-1 opacity-60 hover:opacity-100"><Trash2 className="size-3" /></button>}</div>
          </div>
        </div>;
      })}
    </div>
    {!!error && data && <p role="status" className="px-4 py-1 text-xs text-error">Connection interrupted. Retrying...</p>}
    <InlineError message={failure} />
    {data?.thread.audience === "legacy" ? <p className="border-t border-line p-3 text-xs text-muted">Previous preview history. Reply in the current client or expert conversation.</p> : canReply && <form onSubmit={send} className="flex items-end gap-2 border-t border-line p-3">
      <textarea aria-label="Support message" placeholder="Type a message..." value={draft} maxLength={5000} rows={2} disabled={busy}
        onChange={(event) => setDraft(event.target.value)}
        className="max-h-36 min-h-12 flex-1 resize-y rounded-btn border border-line bg-cream px-3 py-2 text-sm text-navy" />
      <Button type="submit" disabled={busy || !draft.trim()} className="px-3 py-2.5"><Send className="size-4" /><span>{busy ? "Sending..." : "Send"}</span></Button>
    </form>}
  </section>;
}
