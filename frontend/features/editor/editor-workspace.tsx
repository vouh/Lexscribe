"use client";

/**
 * Transcript editor workspace — Owner: Dev 2 (Kibiru).
 *
 * Loads one assignment (?assignment=<id>): synced media player, one Tiptap editor per speaker turn,
 * confidence highlighting, inline {{SENS:*}} tags, glossary and snippets, per-segment autosave with
 * correction history on the backend, and Submit to QA (transcriber) or the QA rubric (proofreader).
 */

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Editor } from "@tiptap/react";
import { CheckCircle2, PenLine, Plus, Send, ShieldAlert } from "lucide-react";
import { Badge, Button, Card, CardTitle, EmptyState } from "@/components/ui/primitives";
import { errorMessage, workerApi } from "@/lib/api/worker";
import { TermList } from "./glossary-panel";
import { caseTypeLabel, dueFmt, statusMeta, tierLabel, transcriptTypeLabel } from "@/lib/worker-labels";
import { ErrorCard, InlineError, LoadingCard } from "@/components/ui/states";
import type { Segment, SegmentPatch, Speaker, Workspace } from "@/lib/api/worker-types";
import { useResource } from "@/lib/api/use-resource";
import { MediaPlayer, type PlayerHandle } from "./media-player";
import { QaReviewPanel } from "@/features/qa/qa-review-panel";
import { SegmentEditor, type SaveState } from "./segment-editor";
import { SENSITIVE_TAGS, tagMarkup, type SensitiveCode } from "./sensitive-tags";
import { snippetsFor } from "./snippets";

const SHORTCUTS = [
  ["Esc", "Play / pause"],
  ["F7", "Rewind 3s"],
  ["F8", "Forward 3s"],
  ["Ctrl + ↑ / ↓", "Playback speed"],
  ["Ctrl + Shift + S", "Insert sensitive tag"],
  ["Ctrl + Shift + T", "Jump audio to segment"],
] as const;

export function EditorWorkspace() {
  const assignmentId = useSearchParams().get("assignment");
  if (!assignmentId) return <PickAssignment />;
  return <LoadedWorkspace key={assignmentId} assignmentId={assignmentId} />;
}

function PickAssignment() {
  const { data, error, loading, reload } = useResource(() => workerApi.assignments());
  if (loading && !data) return <LoadingCard rows={3} />;
  if (error) return <ErrorCard error={error} onRetry={reload} />;
  const open = data?.filter((a) => a.status === "in_progress" || a.status === "returned") ?? [];
  return (
    <Card>
      {open.length === 0 ? (
        <EmptyState
          icon={PenLine}
          title="No transcript open"
          description="Accept a job from your queue, then open it here to verify the draft against the audio."
          action={
            <Link href="/worker/queue" className="text-sm font-semibold text-violet hover:underline">
              Go to Job Queue
            </Link>
          }
        />
      ) : (
        <>
          <CardTitle>Choose an assignment</CardTitle>
          <ul className="divide-y divide-line-neutral">
            {open.map((a) => (
              <li key={a.id} className="flex items-center justify-between gap-3 py-3 text-sm">
                <span>
                  <span className="font-mono font-medium text-navy">{a.order.reference}</span>{" "}
                  <span className="text-muted">
                    · {transcriptTypeLabel[a.order.transcript_type]} · due {dueFmt.format(new Date(a.due_at))} CT
                  </span>
                </span>
                <Link href={`/worker/workspace?assignment=${a.id}`} className="font-semibold text-violet hover:underline">
                  Open
                </Link>
              </li>
            ))}
          </ul>
        </>
      )}
    </Card>
  );
}

function LoadedWorkspace({ assignmentId }: { assignmentId: string }) {
  const { data, error, loading, reload, setData } = useResource(() => workerApi.workspace(assignmentId), [assignmentId]);
  if (loading && !data) return <LoadingCard rows={8} />;
  if (error || !data) return <ErrorCard error={error} onRetry={reload} />;
  return <WorkspaceBody ws={data} setWs={(ws) => setData(ws)} />;
}

function WorkspaceBody({ ws, setWs }: { ws: Workspace; setWs: (ws: Workspace) => void }) {
  const { assignment, editable } = ws;
  const order = assignment.order;
  const player = useRef<PlayerHandle>(null);
  const activeEditor = useRef<{ editor: Editor; segmentId: string } | null>(null);
  const [segments, setSegments] = useState<Segment[]>(ws.segments);
  const [speakers, setSpeakers] = useState<Speaker[]>(ws.speakers);
  const [positionMs, setPositionMs] = useState(0);
  const [saveStates, setSaveStates] = useState<Record<string, SaveState>>({});
  const [tagType, setTagType] = useState<SensitiveCode>("OTHER");
  const [declared, setDeclared] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [newSpeaker, setNewSpeaker] = useState("");

  const isProofreader = assignment.role === "proofreader";

  const playingId = useMemo(
    () => segments.find((s) => positionMs >= s.start_ms && positionMs < s.end_ms)?.id ?? null,
    [segments, positionMs],
  );

  const save = useCallback((id: string, patch: SegmentPatch) => workerApi.saveSegment(id, patch), []);
  const onSaved = useCallback(
    (updated: Segment) => setSegments((cur) => cur.map((s) => (s.id === updated.id ? updated : s))),
    [],
  );
  const onSaveState = useCallback(
    (id: string, state: SaveState) => setSaveStates((cur) => (cur[id] === state ? cur : { ...cur, [id]: state })),
    [],
  );
  const onFocusEditor = useCallback((editor: Editor, segmentId: string) => {
    activeEditor.current = { editor, segmentId };
  }, []);
  const seek = useCallback((ms: number) => player.current?.seek(ms), []);

  const insert = useCallback((text: string) => {
    const target = activeEditor.current?.editor;
    if (target && !target.isDestroyed) target.chain().focus().insertContent(text).run();
  }, []);

  // Player and tagging shortcuts (work while typing in the editor).
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") {
        e.preventDefault();
        player.current?.toggle();
      } else if (e.key === "F7") {
        e.preventDefault();
        player.current?.skip(-3000);
      } else if (e.key === "F8") {
        e.preventDefault();
        player.current?.skip(3000);
      } else if (e.ctrlKey && (e.key === "ArrowUp" || e.key === "ArrowDown")) {
        e.preventDefault();
        player.current?.changeSpeed(e.key === "ArrowUp" ? 1 : -1);
      } else if (e.ctrlKey && e.shiftKey && e.key.toLowerCase() === "s") {
        e.preventDefault();
        insert(tagMarkup(tagType));
      } else if (e.ctrlKey && e.shiftKey && e.key.toLowerCase() === "t") {
        e.preventDefault();
        const seg = segments.find((s) => s.id === activeEditor.current?.segmentId);
        if (seg) player.current?.seek(seg.start_ms);
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [insert, tagType, segments]);

  const states = Object.values(saveStates);
  const saving = states.includes("saving");
  const saveProblem = states.some((s) => s === "error" || s === "conflict");
  const unchecked = segments.filter((s) => s.review_status === "pending" && !s.flagged).length;
  const lowPending = segments.filter(
    (s) => s.confidence !== null && s.confidence < ws.confidence_threshold && s.review_status === "pending",
  ).length;

  async function addSegment() {
    setMessage(null);
    const last = segments.at(-1);
    const start = Math.max(player.current?.currentMs() ?? 0, last?.end_ms ?? 0);
    try {
      const seg = await workerApi.createSegment(assignment.id, {
        start_ms: start,
        end_ms: start + 5000,
        speaker_id: last?.speaker_id ?? null,
        text: "",
      });
      setSegments((cur) => [...cur, seg]);
    } catch (e) {
      setMessage(errorMessage(e));
    }
  }

  async function addSpeaker() {
    const name = newSpeaker.trim();
    if (!name) return;
    setMessage(null);
    try {
      const label = String.fromCharCode(65 + speakers.length);
      const sp = await workerApi.addSpeaker(assignment.id, label, name.toUpperCase());
      setSpeakers((cur) => [...cur, sp]);
      setNewSpeaker("");
    } catch (e) {
      setMessage(errorMessage(e));
    }
  }
  async function renameSpeaker(sp: Speaker, displayName: string) {
    if (!displayName.trim() || displayName === sp.display_name) return;
    try {
      const updated = await workerApi.renameSpeaker(sp.id, displayName.trim());
      setSpeakers((cur) => cur.map((s) => (s.id === updated.id ? updated : s)));
    } catch (e) {
      setMessage(errorMessage(e));
    }
  }

  async function submit() {
    setSubmitting(true);
    setMessage(null);
    try {
      const res = await workerApi.submit(assignment.id, declared);
      setWs({ ...ws, assignment: res.assignment, editable: false, segments, speakers });
      setNotice(
        res.sensitive_index_empty
          ? "Submitted to QA. No sensitive data was tagged; the index records an affirmative empty result."
          : `Submitted to QA with ${res.sensitive_tag_count} sensitive tag(s) harvested into the index.`,
      );
    } catch (e) {
      setMessage(errorMessage(e));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="grid gap-6 xl:grid-cols-[1fr_340px]">
      <div className="space-y-6">
        <MediaPlayer ref={player} media={ws.media} onTime={setPositionMs} />

        {notice && (
          <p role="status" className="flex items-center gap-2 rounded-btn bg-success-tint px-4 py-3 text-sm text-success-ink">
            <CheckCircle2 className="size-4" /> {notice}
          </p>
        )}

        <Card>
          <CardTitle
            action={
              <span className="text-sm text-muted" aria-live="polite">
                {!editable ? "Read only" : saveProblem ? <span className="text-error">Not saved</span> : saving ? "Saving…" : "All changes saved"}
              </span>
            }
          >
            {order.ai_authorized ? "AI Draft" : "Transcript"} — {order.reference}
          </CardTitle>
          <p className="mb-4 text-sm text-muted">
            {order.ai_authorized
              ? `Segments below ${Math.round(ws.confidence_threshold * 100)}% confidence are highlighted. AI drafts are never final: verify every line against the audio.`
              : "AI is off for this order. Transcribe manually from the audio."}{" "}
            Tick each segment once checked, or flag it for the reviewer.
          </p>

          {segments.length === 0 ? (
            <EmptyState
              icon={PenLine}
              title={order.ai_authorized ? "The AI draft isn't ready yet" : "No segments yet"}
              description={
                order.ai_authorized
                  ? "The draft appears here when transcription finishes. You can also start typing segments yourself."
                  : "Add the first speaker turn, then keep adding segments as you transcribe."
              }
            />
          ) : (
            <ol className="divide-y divide-line-neutral">
              {segments.map((s) => (
                <SegmentEditor
                  key={s.id}
                  segment={s}
                  speakers={speakers}
                  editable={editable}
                  playing={s.id === playingId}
                  threshold={ws.confidence_threshold}
                  onSeek={seek}
                  onFocusEditor={onFocusEditor}
                  save={save}
                  onSaved={onSaved}
                  onSaveState={onSaveState}
                />
              ))}
            </ol>
          )}

          {editable && (
            <button
              type="button"
              onClick={addSegment}
              className="mt-4 inline-flex items-center gap-1 text-sm font-semibold text-violet hover:underline"
            >
              <Plus className="size-4" /> Add segment at current position
            </button>
          )}
        </Card>

        <InlineError message={message} />

        {editable && !isProofreader && (
          <Card>
            <CardTitle>Submit to QA</CardTitle>
            <ul className="mb-4 space-y-1 text-sm text-navy-soft">
              <li>{unchecked === 0 ? "✓ Every segment is verified or flagged" : `${unchecked} segment(s) still to check`}</li>
              {lowPending > 0 && <li className="text-warning-ink">{lowPending} low-confidence segment(s) not yet checked</li>}
            </ul>
            <label className="mb-4 flex items-start gap-2 text-sm text-navy">
              <input type="checkbox" checked={declared} onChange={(e) => setDeclared(e.target.checked)} className="mt-1 accent-violet" />
              I played the full recording and checked every segment against it. Uncertain passages are flagged.
            </label>
            <Button type="button" disabled={!declared || unchecked > 0 || saving || saveProblem || submitting} onClick={submit}>
              <Send className="size-4" /> {submitting ? "Submitting…" : "Submit to QA"}
            </Button>
          </Card>
        )}
      </div>

      <aside className="space-y-6">
        {editable && isProofreader && (
          <QaReviewPanel
            assignmentId={assignment.id}
            onDone={(r) => {
              if (r.outcome === "pass") setWs({ ...ws, editable: false, segments, speakers });
              setNotice(
                r.outcome === "pass"
                  ? `Approved with a score of ${r.score}. The order moves to delivery.`
                  : "Returned to the transcriber for rework.",
              );
            }}
          />
        )}

        <Card>
          <CardTitle>Order Details</CardTitle>
          <dl className="grid grid-cols-2 gap-y-2 text-sm">
            <dt className="text-muted">Status</dt>
            <dd>
              <Badge tone={statusMeta[assignment.status].tone}>{statusMeta[assignment.status].label}</Badge>
            </dd>
            <dt className="text-muted">Format</dt>
            <dd className="text-navy">{transcriptTypeLabel[order.transcript_type]}</dd>
            <dt className="text-muted">Case type</dt>
            <dd className="text-navy">{caseTypeLabel[order.case_type]}</dd>
            <dt className="text-muted">Verbatim</dt>
            <dd className="text-navy">{order.verbatim_mode === "true" ? "True verbatim" : "Clean verbatim"}</dd>
            <dt className="text-muted">Certified</dt>
            <dd className="text-navy">{order.certification_required ? "Yes" : "No"}</dd>
            <dt className="text-muted">Timestamps</dt>
            <dd className="text-navy">{order.timestamps_required ? "Required" : "No"}</dd>
            <dt className="text-muted">Tier / due</dt>
            <dd className="text-navy">
              {tierLabel[order.delivery_tier]} · {dueFmt.format(new Date(assignment.due_at))}
            </dd>
            {assignment.contains_sensitive && (
              <>
                <dt className="text-muted">Sensitive</dt>
                <dd>
                  <Badge tone="error">Tagged data</Badge>
                </dd>
              </>
            )}
          </dl>
          {order.case_type === "juvenile" || order.case_type === "parental_rights" ? (
            <p className="mt-4 rounded-btn bg-error-tint px-3 py-2 text-xs text-error">
              TRAP 9.8: use the minor&apos;s initials or alias from the first keystroke.
            </p>
          ) : null}
        </Card>

        {editable && (
          <Card>
            <CardTitle>Insert</CardTitle>
            <div className="mb-4 flex items-center gap-2">
              <ShieldAlert className="size-4 shrink-0 text-terracotta" />
              <select
                aria-label="Sensitive tag type"
                value={tagType}
                onChange={(e) => setTagType(e.target.value as SensitiveCode)}
                className="min-w-0 flex-1 rounded-btn border border-line bg-surface px-2 py-1.5 text-sm text-navy"
              >
                {SENSITIVE_TAGS.map((t) => (
                  <option key={t.code} value={t.code}>
                    {t.label}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => insert(tagMarkup(tagType))}
                className="rounded-btn border border-line px-3 py-1.5 text-sm font-semibold text-navy hover:bg-cream"
              >
                Tag
              </button>
            </div>
            <p className="mb-2 text-xs text-muted">Tag, don&apos;t delete: the words stay; a person decides redaction.</p>
            <div className="flex flex-wrap gap-2">
              {snippetsFor(order.transcript_type).map((s) => (
                <button
                  key={s.label}
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => insert(s.text)}
                  className="rounded-pill bg-cream px-3 py-1 text-xs font-semibold text-navy hover:bg-cream-2"
                >
                  {s.label}
                </button>
              ))}
            </div>
          </Card>
        )}

        <Card>
          <CardTitle>Speakers</CardTitle>
          {speakers.length === 0 && <p className="mb-3 text-sm text-muted">No speakers yet.</p>}
          <ul className="space-y-2">
            {speakers.map((sp) => (
              <li key={sp.id} className="flex items-center gap-2 text-sm">
                <span className="w-6 font-mono text-xs text-muted">{sp.label}</span>
                <input
                  aria-label={`Name for speaker ${sp.label}`}
                  defaultValue={sp.display_name ?? ""}
                  disabled={!editable}
                  placeholder="e.g. THE COURT"
                  onBlur={(e) => renameSpeaker(sp, e.target.value)}
                  className="min-w-0 flex-1 rounded-btn border border-line bg-surface px-2 py-1 uppercase"
                />
              </li>
            ))}
          </ul>
          {editable && (
            <form
              className="mt-3 flex gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                void addSpeaker();
              }}
            >
              <input
                value={newSpeaker}
                onChange={(e) => setNewSpeaker(e.target.value)}
                placeholder="Add speaker"
                className="min-w-0 flex-1 rounded-btn border border-line bg-surface px-2 py-1 text-sm uppercase"
              />
              <button type="submit" className="text-sm font-semibold text-violet">
                Add
              </button>
            </form>
          )}
        </Card>

        <Card>
          <CardTitle>Matter Glossary</CardTitle>
          <TermList assignmentId={assignment.id} onPick={editable ? insert : undefined} />
        </Card>

        <Card id="shortcuts">
          <CardTitle>Shortcuts</CardTitle>
          <ul className="space-y-2 text-sm">
            {SHORTCUTS.map(([k, v]) => (
              <li key={k} className="flex justify-between gap-2">
                <kbd className="rounded-md bg-cream px-2 py-0.5 font-mono text-xs text-navy">{k}</kbd>
                <span className="text-navy-soft">{v}</span>
              </li>
            ))}
          </ul>
        </Card>
      </aside>
    </div>
  );
}
