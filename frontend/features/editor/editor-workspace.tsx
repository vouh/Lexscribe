"use client";

/**
 * Transcript editor workspace — Owner: Dev 2 (Kibiru).
 *
 * Loads one assignment (?assignment=<id>): synced media player, one Tiptap editor per speaker turn,
 * confidence highlighting, inline {{SENS:*}} tags, glossary and snippets, per-segment autosave with
 * correction history on the backend, and Submit to QA (transcriber) or the QA rubric (proofreader).
 */

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Editor } from "@tiptap/react";
import { CheckCircle2, PenLine, Plus, Send, Trash2, X } from "lucide-react";
import { useConfirm } from "@/components/ui/confirm-modal-provider";
import { Button, Card, CardTitle, EmptyState } from "@/components/ui/primitives";
import { errorCode, errorMessage, errorStatus, notifyAssignmentsChanged, workerApi } from "@/lib/api/worker";
import { TermList } from "./glossary-panel";
import { caseTypeLabel, dueFmt, transcriptTypeLabel } from "@/lib/worker-labels";
import { ErrorCard, InlineError, LoadingCard } from "@/components/ui/states";
import type { Segment, SegmentPatch, Speaker, TranscriptionModel, TranscriptType, Workspace } from "@/lib/api/worker-types";
import { useResource } from "@/lib/api/use-resource";
import { API_URL, api } from "@/lib/api/client";
import { MediaPlayer, type PlayerHandle } from "./media-player";
import { QaReviewPanel } from "@/features/qa/qa-review-panel";
import { SegmentEditor, type SaveState } from "./segment-editor";
import { CoverageGaps } from "./coverage-gaps";
import { WorkflowSteps, aiBlockedBy } from "./workflow-steps";
import { findSensitiveTags, wrapSensitiveSelection, type SensitiveCode } from "./sensitive-tags";
import { formatMs } from "./time";

const FALLBACK_MODELS: TranscriptionModel[] = [
  { key: "assemblyai-universal", label: "AssemblyAI Universal-3.5 Pro", self_hosted: false, installed: true, permitted: true, coming_soon: false },
  { key: "gpt-4o-transcribe", label: "OpenAI GPT-4o Transcribe", self_hosted: false, installed: false, permitted: false, coming_soon: true },
  { key: "deepgram-nova-3", label: "Deepgram Nova-3", self_hosted: false, installed: false, permitted: false, coming_soon: true },
  { key: "qwen3-asr", label: "Qwen3-ASR 1.7B", self_hosted: true, installed: false, permitted: false, coming_soon: true },
  { key: "parakeet-tdt", label: "NVIDIA Parakeet TDT 0.6B", self_hosted: true, installed: false, permitted: false, coming_soon: true },
];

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
            <Link href="/worker/tasks" className="text-sm font-semibold text-violet hover:underline">
              Go to Tasks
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
                  <span className="font-medium text-navy">
                    {a.order.matter_name || caseTypeLabel[a.order.case_type]}
                  </span>{" "}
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
  // 422 here means a compulsory assessment has to be passed before this task opens.
  if (errorStatus(error) === 422) return (
    <Card>
      <h1 className="font-display text-xl font-bold text-navy">Pass your assessment to open this task</h1>
      <p className="mt-2 text-sm text-navy">{errorMessage(error)}</p>
      <Link href="/worker/assessments" className="mt-4 inline-flex rounded-btn bg-amber px-5 py-2.5 text-sm font-semibold text-on-accent hover:bg-amber-hover">Go to assessments</Link>
    </Card>
  );
  if (error || !data) return <ErrorCard error={error} onRetry={reload} />;
  return <WorkspaceBody ws={data} setWs={(ws) => setData(ws)} />;
}

function WorkspaceBody({ ws, setWs }: { ws: Workspace; setWs: (ws: Workspace) => void }) {
  const { assignment, editable } = ws;
  const router = useRouter();
  const order = assignment.order;
  const player = useRef<PlayerHandle>(null);
  const activeEditor = useRef<{ editor: Editor; segmentId: string } | null>(null);
  const [segments, setSegments] = useState<Segment[]>(ws.segments);
  const [speakers, setSpeakers] = useState<Speaker[]>(ws.speakers);
  const [positionMs, setPositionMs] = useState(0);
  const [saveStates, setSaveStates] = useState<Record<string, SaveState>>({});
  const [tagType, setTagType] = useState<SensitiveCode>("OTHER");
  const [declared, setDeclared] = useState(false);
  const [gaps, setGaps] = useState(0);
  const [gapsConfirmed, setGapsConfirmed] = useState(false);
  const [includeTimestamps, setIncludeTimestamps] = useState(order.timestamp_mode ? order.timestamp_mode !== "off" : order.timestamps_required);
  const [completeOpen, setCompleteOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [newSpeaker, setNewSpeaker] = useState("");
  const [sideTab, setSideTab] = useState<"tagged" | "speakers" | "glossary">("speakers");
  const [toolsOpen, setToolsOpen] = useState(false);

  const isProofreader = assignment.role === "proofreader";

  const playingId = useMemo(
    () => segments.find((s) => positionMs >= s.start_ms && positionMs < s.end_ms)?.id ?? null,
    [segments, positionMs],
  );

  const save = useCallback((id: string, patch: SegmentPatch) => workerApi.saveSegment(id, patch), []);
  const onSaved = useCallback(
    (updated: Segment) => setSegments((cur) => cur.map((s) => (s.id === updated.id ? updated : s))
      .sort((a,b)=>a.start_ms-b.start_ms || a.segment_index-b.segment_index)),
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
  const deleteSegment = useCallback(
    async (segmentId: string) => {
      setMessage(null);
      try {
        await workerApi.deleteSegment(segmentId);
        setSegments((cur) => cur.filter((s) => s.id !== segmentId));
        setSaveStates((cur) => {
          const next = { ...cur };
          delete next[segmentId];
          return next;
        });
      } catch (e) {
        setMessage(errorMessage(e));
      }
    },
    [],
  );
  const splitSegment = useCallback(async (segment: Segment, at: number, offset: number) => {
    const result = await workerApi.splitSegment(segment.id, { version: segment.version, at_ms: at, text_offset: offset });
    setSegments((cur) => {
      const updates = new Map(result.updated.map((s) => [s.id, s]));
      return [...cur.map((s) => updates.get(s.id) ?? s), result.segment]
        .sort((a, b) => a.start_ms - b.start_ms || a.segment_index - b.segment_index);
    });
  }, []);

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
        if (activeEditor.current && !activeEditor.current.editor.isDestroyed) {
          wrapSensitiveSelection(activeEditor.current.editor, tagType);
        }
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
  const unchecked = segments.filter((s) => s.review_status === "pending").length;
  const coverageKey = segments.map((s) => `${s.start_ms}-${s.end_ms}`).join();
  const lowPending = segments.filter(
    (s) => s.confidence !== null && s.confidence < ws.confidence_threshold && s.review_status === "pending",
  ).length;

  async function addSegment(type: "dialogue" | "action" = "dialogue") {
    setMessage(null);
    const start = Math.round(player.current?.currentMs() ?? positionMs);
    const last = segments.filter((s) => s.start_ms <= start && s.segment_type === "dialogue").at(-1);
    try {
      const result = await workerApi.createSegment(assignment.id, {
        start_ms: start,
        end_ms: type === "action" ? start : Math.max(start, (ws.media.duration_seconds ?? 0) * 1000, start + 5000),
        speaker_id: type === "dialogue" ? last?.speaker_id ?? null : null,
        text: "",
        segment_type: type,
        capture_boundary: true,
      });
      setSegments((cur) => {
        const updates = new Map(result.updated.map((s) => [s.id, s]));
        return [...cur.map((s) => updates.get(s.id) ?? s), result.segment]
          .sort((a, b) => a.start_ms - b.start_ms || a.segment_index - b.segment_index);
      });
    } catch (e) {
      setMessage(errorMessage(e));
    }
  }

  async function addSpeaker() {
    const name = newSpeaker.trim();
    if (!name) return;
    setMessage(null);
    try {
      const used = new Set(speakers.map((s) => s.label));
      let label = "A";
      for (let i = 0; i < 26; i++) {
        const candidate = String.fromCharCode(65 + i);
        if (!used.has(candidate)) {
          label = candidate;
          break;
        }
      }
      const sp = await workerApi.addSpeaker(assignment.id, label, name.toUpperCase());
      setSpeakers((cur) => [...cur, sp]);
      setNewSpeaker("");
    } catch (e) {
      setMessage(errorMessage(e));
    }
  }
  async function renameSpeaker(sp: Speaker, displayName: string) {
    const name = displayName.trim().toUpperCase();
    if (!name || name === (sp.display_name || "").trim().toUpperCase()) return;
    try {
      const updated = await workerApi.renameSpeaker(sp.id, name);
      setSpeakers((cur) => cur.map((s) => (s.id === updated.id ? updated : s)));
    } catch (e) {
      setMessage(errorMessage(e));
    }
  }
  async function deleteSpeaker(sp: Speaker) {
    setMessage(null);
    try {
      await workerApi.deleteSpeaker(sp.id);
      setSpeakers((cur) => cur.filter((s) => s.id !== sp.id));
      setSegments((cur) =>
        cur.map((seg) => (seg.speaker_id === sp.id ? { ...seg, speaker_id: null } : seg)),
      );
    } catch (e) {
      setMessage(errorMessage(e));
    }
  }

  function openCompleteModal() {
    setDeclared(false);
    setGapsConfirmed(false);
    setMessage(null);
    setCompleteOpen(true);
  }

  function closeCompleteModal() {
    if (submitting) return;
    setCompleteOpen(false);
    setDeclared(false);
  }

  useEffect(() => {
    if (!completeOpen) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") closeCompleteModal();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [completeOpen, submitting]);

  async function submit() {
    setSubmitting(true);
    setMessage(null);
    try {
      const lint = await workerApi.formatLint(assignment.id);
      if (!lint.ok) {
        const first = lint.issues.find((issue) => issue.blocking)?.message || "Format validation failed";
        throw new Error(first);
      }
      const res = await workerApi.submit(assignment.id, declared, includeTimestamps, gapsConfirmed);
      setCompleteOpen(false);
      setWs({ ...ws, assignment: res.assignment, editable: false, segments, speakers });
      notifyAssignmentsChanged();
      router.push("/worker/submitted");
    } catch (e) {
      setMessage(errorMessage(e));
    } finally {
      setSubmitting(false);
    }
  }

  if (assignment.status === "submitted_qa" || assignment.status === "completed") {
    const excerpt = segments.filter((segment) => segment.text.trim()).slice(0, 3);
    const speakerById = new Map(speakers.map((speaker) => [speaker.id, speaker]));

    return (
      <main className="w-full space-y-5">
        <header className="space-y-2">
          <p className="text-sm font-medium text-muted">{order.reference}</p>
          <h1 className="font-display text-2xl font-semibold text-navy">Submitted to QA</h1>
          <p className="text-sm text-navy-soft">Your transcript has been submitted for review.</p>
        </header>

        <MediaPlayer
          ref={player}
          media={ws.media}
          onTime={setPositionMs}
          title={order.matter_name || caseTypeLabel[order.case_type]}
        />

        <section className="rounded-card border border-line bg-surface">
          <div className="border-b border-line-neutral px-5 py-3">
            <h2 className="font-semibold text-navy">Transcript excerpt</h2>
          </div>
          {excerpt.length ? (
            <ol className="divide-y divide-line-neutral">
              {excerpt.map((segment) => {
                const speaker = segment.speaker_id ? speakerById.get(segment.speaker_id) : null;
                return (
                  <li key={segment.id} className="flex gap-4 px-5 py-3 text-sm">
                    <span className="shrink-0 font-mono text-xs text-muted">{formatMs(segment.start_ms)}</span>
                    <p className="min-w-0 text-navy">
                      {speaker && (
                        <span className="mr-2 font-semibold">
                          {(speaker.display_name || "").trim() || `Unnamed (${speaker.label})`}
                        </span>
                      )}
                      {segment.text}
                    </p>
                  </li>
                );
              })}
            </ol>
          ) : (
            <p className="px-5 py-4 text-sm text-muted">No transcript text is available yet.</p>
          )}
        </section>
        <ReferenceDownloads redactedRequested={order.redacted_copy_required} assignmentId={assignment.id}
          onError={setMessage} />
        {message && <p role="alert" className="text-sm text-error">{message}</p>}

        <Link href="/worker/submitted" className="inline-flex text-sm font-semibold text-violet hover:underline">
          Back to submitted tasks
        </Link>
      </main>
    );
  }

  const canMarkComplete = editable && !isProofreader && segments.length > 0;
  const canSubmit = declared && (gaps === 0 || gapsConfirmed) && unchecked === 0 && !saving && !saveProblem && !submitting;

  return (
    <div className="w-full space-y-4">
      {ws.format_profile?.template && <p className="text-xs text-muted">
        {ws.format_profile.template.valid
          ? `${ws.format_profile.template.catalog_version} · ${ws.format_profile.template.label} · v${ws.format_profile.template.version}`
          : "Template requires admin review"}
      </p>}
      {(saving || saveProblem) && (
        <p className={`text-right text-xs ${saveProblem ? "text-error" : "text-muted"}`} aria-live="polite">
          {saveProblem ? "Not saved" : "Saving…"}
        </p>
      )}

      {editable && <WorkflowSteps segments={segments} reviewing={isProofreader} />}

      <EditorToolsPanel
        open={toolsOpen}
        setOpen={setToolsOpen}
        sideTab={sideTab}
        setSideTab={setSideTab}
        editable={editable}
        insert={insert}
        speakers={speakers}
        segments={segments}
        newSpeaker={newSpeaker}
        setNewSpeaker={setNewSpeaker}
        addSpeaker={addSpeaker}
        renameSpeaker={renameSpeaker}
        deleteSpeaker={deleteSpeaker}
        assignmentId={assignment.id}
        onSeek={seek}
        onMarkComplete={canMarkComplete ? openCompleteModal : undefined}
      />

      <MediaPlayer
        ref={player}
        media={ws.media}
        onTime={setPositionMs}
        title={order.matter_name || caseTypeLabel[order.case_type]}
        onRefresh={async () => { const fresh = await workerApi.workspace(assignment.id); setWs({ ...ws, media: fresh.media }); }}
      >
        {editable && !isProofreader && order.ai_authorized && (
          <TranscriptionEngine
            assignmentId={assignment.id}
            aiRunsUsed={ws.ai_runs_used ?? 0}
            maxAiRuns={ws.max_ai_runs ?? 3}
            aiAuthorized={order.ai_authorized}
            blocked={aiBlockedBy(segments)}
            onDraftReady={async () => {
              const fresh = await workerApi.workspace(assignment.id);
              setWs(fresh);
              setSegments(fresh.segments);
              setSpeakers(fresh.speakers);
              setNotice(`AI draft loaded (${fresh.segments.length} segment(s)).`);
            }}
            onError={setMessage}
          />
        )}
      </MediaPlayer>
      <ReferenceFiles assignmentId={assignment.id} />

      <div
        className={
          editable && isProofreader
            ? "grid w-full gap-4 xl:grid-cols-[minmax(0,1fr)_280px]"
            : "w-full"
        }
      >
        <div className="min-w-0 w-full space-y-4">
          {notice && (
            <p role="status" className="flex items-center gap-2 text-sm text-success-ink">
              <CheckCircle2 className="size-4 shrink-0" /> {notice}
            </p>
          )}
          <InlineError message={message} />

          <section className="w-full rounded-card border-2 border-navy/10 bg-surface shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line-neutral px-4 py-3">
              <h2 className="font-display text-lg font-semibold text-navy">Transcript</h2>
              {editable && (
                  <div className="flex items-center gap-3">
                  <button
                  type="button"
                    onClick={() => void addSegment("action")}
                    className="text-sm font-semibold text-violet hover:underline"
                  >
                    Add action
                  </button>
                  <button
                    type="button"
                    onClick={() => void addSegment()}
                  className="inline-flex items-center gap-1 text-sm font-semibold text-violet hover:underline"
                >
                  <Plus className="size-4" /> Add segment
                </button>
                  </div>
              )}
            </div>
            {segments.length === 0 ? (
              <div className="p-6">
                <EmptyState
                  icon={PenLine}
                  title="No segments yet"
                  description={
                    order.ai_authorized
                      ? "Play the recording and press Add segment at each speaker change. Set the speakers, then run AI to fill in the words."
                      : "Play the recording and press Add segment at each speaker change. Set the speakers, then type the words."
                  }
                />
              </div>
            ) : (
              <ol className="divide-y divide-line-neutral">
                {segments.map((s) => (
                  <SegmentEditor
                    key={s.id}
                    segment={s}
                    actionPhrases={ws.format_profile?.actions}
                    snippets={ws.format_profile?.snippets}
                    glossaryTerms={ws.glossary?.map(g=>g.term)}
                    speakers={speakers}
                    editable={editable}
                    playing={s.id === playingId}
                    threshold={ws.confidence_threshold}
                    transcriptType={order.transcript_type}
                    media={ws.media}
                    onSeek={seek}
                    onPauseMain={() => player.current?.pause()}
                    onFocusEditor={onFocusEditor}
                    save={save}
                    onSaved={onSaved}
                    onSaveState={onSaveState}
                    onDelete={editable ? deleteSegment : undefined}
                      onSplit={editable ? splitSegment : undefined}
                  />
                ))}
              </ol>
            )}
          </section>
        </div>

        {editable && isProofreader && (
          <aside className="space-y-3 xl:sticky xl:top-4 xl:self-start">
            <QaReviewPanel
              assignmentId={assignment.id}
              version={coverageKey}
              onListen={seek}
              onDone={(r) => {
                if (r.outcome === "pass") {
                  setWs({
                    ...ws,
                    assignment: { ...assignment, status: "submitted_qa", submitted_at: new Date().toISOString() },
                    editable: false,
                    segments,
                    speakers,
                  });
                  router.push("/worker/submitted");
                }
                setNotice(
                  r.outcome === "pass"
                    ? `Submitted to admin for final approval (score ${r.score}).`
                    : "Returned to the transcriber for rework.",
                );
              }}
            />
          </aside>
        )}
      </div>

      {editable && isProofreader && order.redacted_copy_required && (
        <RedactionPanel assignmentId={assignment.id} onError={setMessage} />
      )}

      {completeOpen && (
        <CompleteReviewModal
          assignmentId={assignment.id}
          redactedRequested={order.redacted_copy_required}
          segments={segments}
          speakers={speakers}
          unchecked={unchecked}
          lowPending={lowPending}
          declared={declared}
          setDeclared={setDeclared}
          includeTimestamps={includeTimestamps}
          setIncludeTimestamps={setIncludeTimestamps}
          coverage={<CoverageGaps assignmentId={assignment.id} version={coverageKey} confirmed={gapsConfirmed} onConfirm={setGapsConfirmed}
            onFound={setGaps} onListen={(ms) => { closeCompleteModal(); seek(ms); }} />}
          canSubmit={canSubmit}
          submitting={submitting}
          onClose={closeCompleteModal}
          onSubmit={() => void submit()}
          onSave={save}
          onSaved={onSaved}
          onDelete={deleteSegment}
        />
      )}

    </div>
  );
}

function ReferenceDownloads({ assignmentId, redactedRequested, onError }: {
  assignmentId: string; redactedRequested: boolean; onError: (message: string | null) => void;
}) {
  async function download(format: "docx" | "pdf", redacted = false) {
    onError(null);
    try {
      const response = await fetch(`${API_URL}/api/v1/worker/assignments/${assignmentId}/export/${format}?redacted=${redacted}`, { credentials: "include" });
      if (!response.ok) throw new Error(await response.text());
      const url = URL.createObjectURL(await response.blob());
      const link = document.createElement("a");
      link.href = url;
      link.download = `reference${redacted ? "-redacted" : ""}.${format}`;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (e) { onError(errorMessage(e)); }
  }
  return <div className="flex flex-wrap gap-3 text-sm font-semibold text-violet">
    <button onClick={() => void download("docx")}>Download DOCX</button>
    <button onClick={() => void download("pdf")}>Download PDF</button>
    {redactedRequested && <button onClick={() => void download("pdf", true)}>Approved redacted PDF</button>}
  </div>;
}

function ReferenceFiles({assignmentId}:{assignmentId:string}) {
  const {data,error,loading,reload}=useResource(()=>api<{id:string;mime_type:string;url:string|null}[]>(
    `/worker/assignments/${assignmentId}/references`),[assignmentId]);
  if(error)return <ErrorCard error={error} onRetry={reload}/>;
  if(loading||!data?.length)return null;
  return <details className="rounded-card border border-line bg-surface p-3 text-sm text-navy">
    <summary className="cursor-pointer font-semibold">Reference documents</summary>
    {data.map((f,i)=>f.url&&<a key={f.id} href={f.url} target="_blank" rel="noreferrer" className="mt-2 block text-violet">
      Reference {i+1} · {f.mime_type.includes("pdf")?"PDF":"DOCX"}</a>)}
    <button type="button" onClick={reload} className="mt-2 text-xs text-violet">Refresh download links</button>
  </details>;
}

/** Tall final-review dialog: edit segments + Word/PDF-style compiled document preview, then submit. */
function CompleteReviewModal({
  assignmentId,
  redactedRequested,
  segments,
  speakers,
  unchecked,
  lowPending,
  declared,
  setDeclared,
  includeTimestamps,
  setIncludeTimestamps,
  coverage,
  canSubmit,
  submitting,
  onClose,
  onSubmit,
  onSave,
  onSaved,
  onDelete,
}: {
  assignmentId: string;
  redactedRequested: boolean;
  segments: Segment[];
  speakers: Speaker[];
  unchecked: number;
  lowPending: number;
  declared: boolean;
  setDeclared: (value: boolean) => void;
  includeTimestamps: boolean;
  setIncludeTimestamps: (value: boolean) => void;
  coverage: React.ReactNode;
  canSubmit: boolean;
  submitting: boolean;
  onClose: () => void;
  onSubmit: () => void;
  onSave: (id: string, patch: SegmentPatch) => Promise<Segment>;
  onSaved: (segment: Segment) => void;
  onDelete: (segmentId: string) => Promise<void>;
}) {
  const confirm = useConfirm();
  const speakerById = useMemo(() => new Map(speakers.map((s) => [s.id, s])), [speakers]);
  const segmentsRef = useRef(segments);
  segmentsRef.current = segments;
  const drafts = useRef<Record<string, string>>({});
  const timers = useRef<Record<string, ReturnType<typeof setTimeout>>>({});
  const inFlight = useRef<Record<string, Promise<void>>>({});
  const [draftTexts, setDraftTexts] = useState<Record<string, string>>(() =>
    Object.fromEntries(segments.map((s) => [s.id, s.text])),
  );
  const [reviewBusy, setReviewBusy] = useState(false);
  const [reviewError, setReviewError] = useState<string | null>(null);
  const [view, setView] = useState<"edit" | "word" | "pdf">("word");
  const [previewHtml, setPreviewHtml] = useState<string | null>(null);
  const [previewMeta, setPreviewMeta] = useState<{ page_count: number; lines_per_page: number } | null>(null);
  const [previewBusy, setPreviewBusy] = useState(false);

  async function downloadReference(format: "docx" | "pdf", redacted = false) {
    setReviewError(null);
    try {
      await flushDrafts();
      const response = await fetch(`${API_URL}/api/v1/worker/assignments/${assignmentId}/export/${format}?redacted=${redacted}`, { credentials: "include" });
      if (!response.ok) throw new Error(await response.text());
      const url = URL.createObjectURL(await response.blob());
      const link = document.createElement("a");
      link.href = url;
      link.download = `reference${redacted ? "-redacted" : ""}.${format}`;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (e) { setReviewError(errorMessage(e)); }
  }

  useEffect(() => {
    setDraftTexts((prev) => {
      const next = { ...prev };
      for (const s of segments) {
        if (!(s.id in drafts.current)) next[s.id] = s.text;
      }
      for (const id of Object.keys(next)) {
        if (!segments.some((s) => s.id === id)) delete next[id];
      }
      return next;
    });
  }, [segments]);

  useEffect(() => {
    return () => {
      for (const timer of Object.values(timers.current)) clearTimeout(timer);
    };
  }, []);

  async function flushDrafts() {
    for (const segment of segmentsRef.current) {
      clearTimeout(timers.current[segment.id]);
      await saveDraft(segment.id);
    }
  }

  async function loadDocumentPreview() {
    setPreviewBusy(true);
    setReviewError(null);
    try {
      await flushDrafts();
      const preview = await workerApi.preview(assignmentId, includeTimestamps);
      setPreviewHtml(preview.html);
      setPreviewMeta({ page_count: preview.page_count, lines_per_page: preview.lines_per_page });
    } catch (error) {
      setPreviewHtml(null);
      setPreviewMeta(null);
      setReviewError(error instanceof Error ? error.message : errorMessage(error));
    } finally {
      setPreviewBusy(false);
    }
  }

  useEffect(() => {
    if (view === "edit") return;
    void loadDocumentPreview();
    // Reload when timestamps toggle or segment set changes while on document tab.
    // eslint-disable-next-line react-hooks/exhaustive-deps -- intentional: refresh on view/timestamps/segments
  }, [view, includeTimestamps, segments.length, assignmentId]);

  function scheduleSave(segmentId: string, text: string) {
    drafts.current[segmentId] = text;
    setDraftTexts((cur) => ({ ...cur, [segmentId]: text }));
    clearTimeout(timers.current[segmentId]);
    timers.current[segmentId] = setTimeout(() => {
      void saveDraft(segmentId).catch((error) => setReviewError(error instanceof Error ? error.message : "Could not save this segment."));
    }, 500);
  }

  function saveDraft(segmentId: string): Promise<void> {
    const active = inFlight.current[segmentId];
    if (active) return active;
    const latest = drafts.current[segmentId];
    const current = segmentsRef.current.find((s) => s.id === segmentId);
    if (!current || latest === undefined || latest === current.text) {
      delete drafts.current[segmentId];
      return Promise.resolve();
    }
    const request = (async () => {
      const updated = await onSave(segmentId, { text: latest, version: current.version });
      segmentsRef.current = segmentsRef.current.map((s) => (s.id === updated.id ? updated : s));
      onSaved(updated);
      if (drafts.current[segmentId] === latest) delete drafts.current[segmentId];
    })().finally(() => {
      delete inFlight.current[segmentId];
    });
    inFlight.current[segmentId] = request;
    return request;
  }

  async function saveAndSubmit() {
    setReviewBusy(true);
    setReviewError(null);
    try {
      await flushDrafts();
      if (Object.keys(drafts.current).length) throw new Error("Some edits are still saving. Try submitting again.");
      onSubmit();
    } catch (error) {
      setReviewError(error instanceof Error ? error.message : "Could not save the final transcript.");
    } finally {
      setReviewBusy(false);
    }
  }

  async function deleteFromReview(segmentId: string) {
    setReviewBusy(true);
    setReviewError(null);
    try {
      clearTimeout(timers.current[segmentId]);
      await saveDraft(segmentId);
      await onDelete(segmentId);
      delete drafts.current[segmentId];
      setDraftTexts((cur) => {
        const next = { ...cur };
        delete next[segmentId];
        return next;
      });
    } catch (error) {
      setReviewError(error instanceof Error ? error.message : "Could not delete this segment.");
    } finally {
      setReviewBusy(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-[100] grid place-items-center bg-black/60 p-3"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="mark-complete-title"
        className="flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-card border border-line bg-surface shadow-2xl"
      >
        <div className="flex items-center justify-between gap-3 border-b border-line px-4 py-2.5">
          <h2 id="mark-complete-title" className="font-display text-lg font-semibold text-navy">
            Final review
          </h2>
          <div className="flex items-center gap-1 rounded-btn border border-line p-0.5">
            {(
              [
                ["word", "Word"],
                ["pdf", "PDF"],
                ["edit", "Edit"],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setView(id)}
                className={`rounded-btn px-3 py-1.5 text-xs font-semibold ${
                  view === id ? "bg-navy text-surface" : "text-navy hover:bg-cream"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
          <button
            type="button"
            aria-label="Close"
            onClick={onClose}
            className="rounded-full p-1.5 text-muted hover:bg-cream hover:text-navy"
          >
            <X className="size-4" aria-hidden />
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto bg-cream/40 px-3 py-3">
          {segments.length === 0 ? (
            <p className="text-sm text-muted">No segments to submit.</p>
          ) : view === "edit" ? (
            <div className="divide-y divide-line overflow-hidden rounded-btn border border-line bg-surface">
              {segments.map((segment) => {
                const speaker = segment.speaker_id ? speakerById.get(segment.speaker_id) : null;
                const speakerName =
                  (speaker?.display_name || "").trim() ||
                  (speaker ? `Unnamed (${speaker.label})` : "— Select speaker —");
                return (
                  <div key={segment.id} className="px-3 py-2.5">
                    <div className="mb-1.5 flex flex-wrap items-center gap-2">
                      <span className="font-mono text-[11px] font-semibold text-violet">
                        {formatMs(segment.start_ms)} – {formatMs(Math.max(segment.end_ms, segment.start_ms))}
                      </span>
                      <span className="text-[11px] font-semibold text-navy">{speakerName}</span>
                      <button
                        type="button"
                        title="Delete segment"
                        disabled={submitting || reviewBusy}
                        onClick={() => {
                          void confirm({
                            title: "Delete segment?",
                            message: "Remove this segment from the transcript?",
                            confirmLabel: "Delete",
                            cancelLabel: "Cancel",
                            tone: "danger",
                          }).then((ok) => {
                            if (ok) void deleteFromReview(segment.id);
                          });
                        }}
                        className="ml-auto grid size-7 place-items-center rounded-btn text-muted hover:bg-error-tint hover:text-terracotta"
                      >
                        <Trash2 className="size-3.5" />
                        <span className="sr-only">Delete segment</span>
                      </button>
                    </div>
                    <textarea
                      value={draftTexts[segment.id] ?? segment.text}
                      disabled={submitting || reviewBusy}
                      onChange={(e) => scheduleSave(segment.id, e.target.value)}
                      rows={Math.max(2, Math.ceil((draftTexts[segment.id] ?? segment.text).length / 90))}
                      className="w-full resize-y rounded-btn border border-line bg-surface px-2.5 py-1.5 text-sm leading-relaxed text-navy outline-none focus:border-amber"
                      aria-label={`Review text for ${speakerName} at ${formatMs(segment.start_ms)}`}
                    />
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-medium text-navy">
                  {previewMeta
                    ? `${previewMeta.page_count} page${previewMeta.page_count === 1 ? "" : "s"} · ${previewMeta.lines_per_page} lines/page`
                    : previewBusy
                      ? "Building…"
                      : "Document preview"}
                </p>
                <button
                  type="button"
                  disabled={previewBusy}
                  onClick={() => void loadDocumentPreview()}
                  className="text-xs font-semibold text-violet hover:underline disabled:opacity-50"
                >
                  Refresh
                </button>
              </div>
              <div className="flex flex-wrap gap-3 text-xs font-semibold text-violet">
                {(["docx", "pdf"] as const).map((format) => <button key={format} type="button"
                  onClick={() => void downloadReference(format)}>Download {format.toUpperCase()}</button>)}
                {redactedRequested && <button type="button" onClick={() => void downloadReference("pdf", true)}>
                  Download approved redacted PDF
                </button>}
              </div>
              {previewHtml ? (
                <iframe
                  title={view === "word" ? "Word preview" : "PDF preview"}
                  className={`h-[min(52vh,28rem)] w-full rounded-btn border border-line bg-white ${
                    view === "pdf" ? "bg-[#3a3a3a]" : ""
                  }`}
                  srcDoc={
                    view === "pdf"
                      ? previewHtml.replace("background:#eef1f6", "background:#3a3a3a")
                      : previewHtml
                  }
                />
              ) : (
                <p className="rounded-btn border border-line bg-surface px-3 py-6 text-center text-sm text-muted">
                  {previewBusy ? "Building preview…" : "No preview yet."}
                </p>
              )}
            </div>
          )}
        </div>

        <div className="space-y-2 border-t border-line bg-surface px-4 py-3">
          {coverage}
          {reviewError && <p role="alert" className="text-xs text-error">{reviewError}</p>}
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <span className="text-xs font-medium text-navy">
              {unchecked === 0 ? "All checked" : `${unchecked} unchecked`}
              {lowPending > 0 ? ` · ${lowPending} low confidence` : ""}
            </span>
            <label className="inline-flex items-center gap-2 text-xs font-medium text-navy">
              <input
                type="checkbox"
                checked={declared}
                onChange={(e) => setDeclared(e.target.checked)}
                className="size-3.5 accent-navy"
              />
              Verified vs audio
            </label>
            <label className="inline-flex items-center gap-2 text-xs font-medium text-navy">
              <input
                type="checkbox"
                checked={includeTimestamps}
                onChange={(e) => setIncludeTimestamps(e.target.checked)}
                className="size-3.5 accent-navy"
              />
              Timestamps
            </label>
            <div className="ml-auto flex gap-2">
              <Button type="button" variant="secondary" onClick={onClose} disabled={submitting}>
                Cancel
              </Button>
              <Button
                type="button"
                disabled={!canSubmit || segments.length === 0 || reviewBusy}
                onClick={() => void saveAndSubmit()}
              >
                <Send className="size-4" /> {submitting || reviewBusy ? "Saving…" : "Submit"}
              </Button>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}

function EditorToolsPanel({
  open,
  setOpen,
  sideTab,
  setSideTab,
  editable,
  insert,
  speakers,
  segments,
  newSpeaker,
  setNewSpeaker,
  addSpeaker,
  renameSpeaker,
  deleteSpeaker,
  assignmentId,
  onSeek,
  onMarkComplete,
}: {
  open: boolean;
  setOpen: (open: boolean) => void;
  sideTab: "tagged" | "speakers" | "glossary";
  setSideTab: (tab: "tagged" | "speakers" | "glossary") => void;
  editable: boolean;
  insert: (text: string) => void;
  speakers: Speaker[];
  segments: Segment[];
  newSpeaker: string;
  setNewSpeaker: (value: string) => void;
  addSpeaker: () => Promise<void>;
  renameSpeaker: (speaker: Speaker, displayName: string) => Promise<void>;
  deleteSpeaker: (speaker: Speaker) => Promise<void>;
  assignmentId: string;
  onSeek: (ms: number) => void;
  onMarkComplete?: () => void;
}) {
  const confirm = useConfirm();
  const unnamedCount = speakers.filter((s) => !(s.display_name || "").trim()).length;
  const taggedRows = useMemo(() => {
    const rows: {
      segmentId: string;
      segmentIndex: number;
      startMs: number;
      label: string;
      markup: string;
      excerpt: string;
    }[] = [];
    for (const seg of segments) {
      const tags = findSensitiveTags(seg.text);
      for (const tag of tags) {
        const start = Math.max(0, tag.index - 24);
        const end = Math.min(seg.text.length, tag.index + tag.markup.length + 24);
        const excerpt = `${start > 0 ? "…" : ""}${seg.text.slice(start, end)}${end < seg.text.length ? "…" : ""}`;
        rows.push({
          segmentId: seg.id,
          segmentIndex: seg.segment_index,
          startMs: seg.start_ms,
          label: tag.label,
          markup: tag.markup,
          excerpt,
        });
      }
    }
    return rows;
  }, [segments]);

  function openModal(tab: "tagged" | "speakers" | "glossary" = "speakers") {
    setSideTab(tab);
    setOpen(true);
  }

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, setOpen]);

  return (
    <>
      <div className="flex w-full flex-wrap items-center gap-3">
        <Button type="button" variant="secondary" onClick={() => openModal(unnamedCount ? "speakers" : "tagged")}>
          Editor tools
          {speakers.length > 0 && (
            <span className="ml-1 text-xs font-medium text-muted">
              · {speakers.length} speaker{speakers.length === 1 ? "" : "s"}
              {unnamedCount ? ` (${unnamedCount} unnamed)` : ""}
            </span>
          )}
          {taggedRows.length > 0 && (
            <span className="ml-1 text-xs font-medium text-terracotta">· {taggedRows.length} tagged</span>
          )}
        </Button>
        {onMarkComplete && (
          <Button type="button" onClick={onMarkComplete} className="shrink-0">
            <CheckCircle2 className="size-4" /> Mark as complete
          </Button>
        )}
      </div>

      {open && (
        <div
          className="fixed inset-0 z-[100] grid place-items-center bg-black/60 p-4 backdrop-blur-sm"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setOpen(false);
          }}
        >
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="editor-tools-title"
            className="flex max-h-[85vh] w-full max-w-lg flex-col overflow-hidden rounded-card border border-line bg-surface shadow-2xl"
          >
            <div className="flex items-start justify-between gap-3 border-b border-line-neutral px-4 py-3">
              <div>
                <h2 id="editor-tools-title" className="font-display text-lg font-semibold text-navy">
                  Editor tools
                </h2>
                <p className="mt-1 text-xs text-muted">
                  Name speakers here. Use the eye on each segment to add tags and markers.
                </p>
              </div>
              <button
                type="button"
                aria-label="Close"
                onClick={() => setOpen(false)}
                className="rounded-full p-2 text-muted hover:bg-cream hover:text-navy"
              >
                <X className="size-4" />
              </button>
            </div>

            <div className="flex border-b border-line-neutral">
              {(
                [
                  ["speakers", "Speakers"],
                  ["tagged", "Tagged index"],
                  ["glossary", "Glossary"],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setSideTab(id)}
                  className={`flex-1 px-2 py-2.5 text-[11px] font-semibold uppercase tracking-wide ${
                    sideTab === id ? "border-b-2 border-amber text-navy" : "text-muted hover:text-navy"
                  }`}
                >
                  {label}
                  {id === "tagged" && taggedRows.length > 0 ? ` (${taggedRows.length})` : ""}
                </button>
              ))}
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto p-4">
              {sideTab === "tagged" && (
                <div className="space-y-3">
                  <p className="text-sm text-navy-soft">
                    Everything marked with <code className="rounded bg-cream px-1">{"{{SENS:…}}"}</code> across the
                    transcript. Open a segment’s <span className="font-semibold text-navy">eye</span> to add or change
                    tags.
                  </p>
                  {taggedRows.length === 0 ? (
                    <p className="text-sm text-muted">No sensitive tags yet.</p>
                  ) : (
                    <ul className="space-y-2">
                      {taggedRows.map((row, i) => (
                        <li key={`${row.segmentId}-${row.markup}-${i}`}>
                          <button
                            type="button"
                            onClick={() => {
                              setOpen(false);
                              onSeek(row.startMs);
                              document.getElementById(`seg-${row.segmentId}`)?.scrollIntoView({
                                behavior: "smooth",
                                block: "center",
                              });
                            }}
                            className="w-full rounded-btn border border-line-neutral bg-cream/40 px-3 py-2.5 text-left hover:border-amber/50 hover:bg-cream"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span className="text-sm font-semibold text-navy">{row.label}</span>
                              <span className="font-mono text-[11px] text-muted">
                                Seg {row.segmentIndex + 1} · {formatMs(row.startMs)}
                              </span>
                            </div>
                            <code className="mt-1 block text-xs text-terracotta">{row.markup}</code>
                            <p className="mt-1 line-clamp-2 text-xs text-muted">{row.excerpt}</p>
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}

              {sideTab === "speakers" && (
                <div className="space-y-4">
                  <p className="text-sm text-navy-soft">
                    Add each <span className="font-semibold text-navy">person talking</span> (lawyer, witness, judge).
                    Then pick their name on each segment.
                  </p>

                  {editable && (
                    <form
                      className="flex gap-2"
                      onSubmit={(e) => {
                        e.preventDefault();
                        void addSpeaker();
                      }}
                    >
                      <input
                        value={newSpeaker}
                        onChange={(e) => setNewSpeaker(e.target.value)}
                        placeholder="Type a name — e.g. MR. SMITH"
                        className="min-w-0 flex-1 rounded-btn border border-line bg-surface px-3 py-2.5 text-sm uppercase"
                        autoFocus={sideTab === "speakers"}
                      />
                      <Button type="submit">Add</Button>
                    </form>
                  )}

                  {speakers.length === 0 ? (
                    <p className="text-sm text-muted">No speakers yet. Add one above.</p>
                  ) : (
                    <ul className="space-y-2">
                      {speakers.map((speaker) => (
                        <li key={speaker.id} className="flex items-center gap-2 text-sm">
                          <span className="w-6 font-mono text-xs text-muted">{speaker.label}</span>
                          <input
                            aria-label={`Name for speaker ${speaker.label}`}
                            defaultValue={speaker.display_name ?? ""}
                            key={`${speaker.id}-${speaker.display_name ?? ""}`}
                            disabled={!editable}
                            placeholder="Name"
                            onBlur={(e) => renameSpeaker(speaker, e.target.value)}
                            className="min-w-0 flex-1 rounded-btn border border-line bg-surface px-3 py-2 uppercase"
                          />
                          {editable && (
                            <button
                              type="button"
                              title="Remove speaker"
                              onClick={() => {
                                void confirm({
                                  title: "Remove speaker?",
                                  message: `Remove ${speaker.display_name || `Speaker ${speaker.label}`}? Segments using this person will show no speaker until you pick another.`,
                                  confirmLabel: "Remove",
                                  cancelLabel: "Cancel",
                                  tone: "danger",
                                }).then((ok) => {
                                  if (ok) void deleteSpeaker(speaker);
                                });
                              }}
                              className="grid size-9 shrink-0 place-items-center rounded-btn border border-line text-muted hover:border-terracotta/40 hover:bg-error-tint hover:text-terracotta"
                            >
                              <Trash2 className="size-4" />
                              <span className="sr-only">Remove</span>
                            </button>
                          )}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}

              {sideTab === "glossary" && <TermList assignmentId={assignmentId} onPick={editable ? insert : undefined} />}
            </div>

            <div className="border-t border-line-neutral px-4 py-3">
              <Button type="button" variant="secondary" className="w-full" onClick={() => setOpen(false)}>
                Done
              </Button>
            </div>
          </section>
        </div>
      )}
    </>
  );
}

function firstUsableModel(rows: TranscriptionModel[]) {
  return rows.find((m) => m.permitted && !(m.coming_soon ?? !m.installed));
}

/** Model picker + Run AI — sits on the Recording card with the audio player. Defaults to the first usable model. */
function RedactionPanel({ assignmentId, onError }: { assignmentId: string; onError: (msg: string | null) => void }) {
  const [status, setStatus] = useState<Record<string, unknown> | null>(null);
  const [busy, setBusy] = useState(false);
  const [reviewed, setReviewed] = useState(false);
  const [notes, setNotes] = useState("");

  async function reload() {
    try {
      setStatus(await workerApi.redactionStatus(assignmentId));
    } catch (e) {
      onError(errorMessage(e));
    }
  }

  useEffect(() => {
    void reload();
  }, [assignmentId]);

  const request = (status?.request || null) as
    | { status?: string; redacted_text?: string | null; review_notes?: string | null }
    | null;
  const entries = (status?.entries ?? []) as { category?: string; tag_type: string; value?: string | null; page?: number; line?: number }[];

  return (
    <section className="rounded-card border border-line bg-surface px-4 py-4">
      <h2 className="font-display text-lg font-semibold text-navy">Redaction approval</h2>
      <p className="mt-1 text-sm text-muted">
        Review tagged sensitive data, approve, then generate the derived redacted copy. The unredacted original stays
        unchanged.
      </p>
      <p className="mt-2 text-sm text-navy-soft">
        Tags: {String(status?.tag_count ?? 0)}
        {status?.index_empty ? " · index empty" : ""}
        {request?.status ? ` · ${request.status}` : " · no request yet"}
      </p>
      <ul className="mt-2 max-h-48 overflow-auto divide-y divide-line-neutral text-sm text-navy">
        {entries.map((entry, index) => <li key={index} className="py-1">
          {entry.tag_type} · {entry.value ?? "Span needs review"} · page {entry.page ?? "?"}, line {entry.line ?? "?"}
        </li>)}
      </ul>
      {request?.status === "pending_approval" && <label className="mt-2 flex items-center gap-2 text-sm">
        <input type="checkbox" checked={reviewed} onChange={(e) => setReviewed(e.target.checked)} />
        I reviewed the selected spans against the client instructions
      </label>}
      <input value={notes} onChange={e => setNotes(e.target.value)} aria-label="Redaction decision notes"
        placeholder="Authorized party and decision notes" className="mt-2 w-full rounded-btn border border-line bg-surface px-3 py-2 text-sm" />
      <div className="mt-3 flex flex-wrap gap-2">
        <Button
          type="button"
          variant="secondary"
          disabled={busy}
          onClick={() => {
            setBusy(true);
            void workerApi
              .requestRedaction(assignmentId)
              .then((next) => { setStatus(next); setReviewed(false); })
              .catch((e) => onError(errorMessage(e)))
              .finally(() => setBusy(false));
          }}
        >
          Request approval
        </Button>
        <Button
          type="button"
          disabled={busy || !reviewed || notes.trim().length < 5 || request?.status !== "pending_approval"}
          onClick={() => {
            setBusy(true);
            void workerApi
              .decideRedaction(assignmentId, { approve: true, notes })
              .then(setStatus)
              .catch((e) => onError(errorMessage(e)))
              .finally(() => setBusy(false));
          }}
        >
          Approve & generate
        </Button>
        <Button
          type="button"
          variant="secondary"
          disabled={busy}
          onClick={() => {
            setBusy(true);
            void workerApi
              .decideRedaction(assignmentId, { approve: false, notes: notes.trim() || "Needs tag fixes" })
              .then(setStatus)
              .catch((e) => onError(errorMessage(e)))
              .finally(() => setBusy(false));
          }}
        >
          Reject
        </Button>
      </div>
      {request?.redacted_text ? (
        <pre className="mt-4 max-h-64 overflow-auto whitespace-pre-wrap rounded-btn border border-line bg-cream/40 p-3 text-xs text-navy">
          {request.redacted_text}
        </pre>
      ) : null}
    </section>
  );
}

function TranscriptionEngine({
  assignmentId,
  aiAuthorized,
  blocked,
  aiRunsUsed,
  maxAiRuns,
  onDraftReady,
  onError,
}: {
  assignmentId: string;
  aiAuthorized: boolean;
  /** Why AI can't run yet, or null. */
  blocked: string | null;
  aiRunsUsed: number;
  maxAiRuns: number;
  onDraftReady: () => Promise<void>;
  onError: (msg: string | null) => void;
}) {
  const confirm = useConfirm();
  const [models, setModels] = useState<TranscriptionModel[]>(FALLBACK_MODELS);
  const [modelKey, setModelKey] = useState(() => firstUsableModel(FALLBACK_MODELS)?.key ?? FALLBACK_MODELS[0]?.key ?? "");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    workerApi
      .transcriptionModels(assignmentId)
      .then((rows) => {
        if (cancelled || rows.length === 0) return;
        setModels(rows);
        setModelKey((current) => {
          const stillValid = rows.some(
            (m) => m.key === current && m.permitted && !(m.coming_soon ?? !m.installed),
          );
          return stillValid ? current : firstUsableModel(rows)?.key ?? rows[0]?.key ?? current;
        });
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [assignmentId]);

  const selectedModel = models.find(
    (m) => m.key === modelKey && m.permitted && !(m.coming_soon ?? !m.installed),
  );

  async function runAi(overwrite = false) {
    if (!selectedModel) {
      onError("No transcription model is available yet.");
      return;
    }
    setBusy(true);
    onError(null);
    try {
      await workerApi.transcribeTask(assignmentId, selectedModel.key, overwrite);
      await onDraftReady();
    } catch (e) {
      const blocked =
        errorCode(e) === "AI_RERUN_BLOCKED" ||
        /worker corrections|already has your edits|refusing to overwrite/i.test(errorMessage(e));
      if (!overwrite && blocked) {
        setBusy(false);
        const ok = await confirm({
          title: "Replace edited transcript?",
          message:
            "You already edited this draft. Running AI again will discard those edits and replace the transcript with a new AI draft. This cannot be undone.",
          confirmLabel: "Replace with AI draft",
          cancelLabel: "Keep my edits",
          tone: "danger",
        });
        if (ok) {
          await runAi(true);
          return;
        }
        onError("AI re-run cancelled — your edits were kept.");
        return;
      }
      onError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  if (!aiAuthorized) {
    return <p className="text-sm text-muted">AI is off — transcribe manually below.</p>;
  }

  if (models.length > 0 && models.every((model) => !model.permitted)) {
    return <p className="text-sm text-muted">AI is disabled for this worker or task — transcribe manually below.</p>;
  }

  return (
    <div className="flex flex-wrap items-end gap-3">
      <label className="min-w-[14rem] flex-1 text-sm">
        <span className="mb-1 block text-xs font-semibold uppercase tracking-wide text-muted">Transcription engine</span>
        <select
          value={modelKey}
          onChange={(e) => setModelKey(e.target.value)}
          className="w-full rounded-btn border border-line bg-surface px-3 py-2 text-sm text-navy"
        >
          {models.map((model) => {
            const comingSoon = model.coming_soon ?? !model.installed;
            return (
              <option key={model.key} value={model.key} disabled={comingSoon || !model.permitted}>
                {model.label}
                {comingSoon ? " — Coming soon" : !model.permitted ? " — Not allowed" : ""}
              </option>
            );
          })}
        </select>
      </label>
      <div className="flex flex-col items-stretch gap-1">
        <Button onClick={() => void runAi()} disabled={busy || !!blocked || !selectedModel || aiRunsUsed >= maxAiRuns}>
          {busy ? "Transcribing…" : "Run AI"}
        </Button>
        <span className="text-[11px] text-muted">
          AI runs {aiRunsUsed}/{maxAiRuns}
        </span>
      </div>
      {blocked && <p className="w-full text-xs text-muted">{blocked}</p>}
    </div>
  );
}
