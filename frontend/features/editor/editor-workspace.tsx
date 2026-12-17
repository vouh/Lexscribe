"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { LoaderCircle, Save, Send, ShieldAlert } from "lucide-react";
import { Badge, Card, CardTitle } from "@/components/ui/primitives";
import { addWorkerSensitiveTag, getWorkerWorkspace, saveWorkerSegment, submitWorkerJobToQa, type WorkerSegment, type WorkerWorkspace } from "@/lib/api/worker";
import { ApiError } from "@/lib/api/client";

type TextSelection = { segmentId: string; start: number; end: number } | null;
type LocalTag = { id: string; segmentId: string; start: number; end: number; tagType: string };

export function EditorWorkspace({ assignmentId }: { assignmentId: string }) {
  const [workspace, setWorkspace] = useState<WorkerWorkspace | null>(null);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [dirtyIds, setDirtyIds] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [busySegment, setBusySegment] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [activeTime, setActiveTime] = useState(0);
  const [selection, setSelection] = useState<TextSelection>(null);
  const [tagType, setTagType] = useState("");
  const [tags, setTags] = useState<LocalTag[]>([]);
  const audioRef = useRef<HTMLAudioElement>(null);

  useEffect(() => {
    let active = true;
    getWorkerWorkspace(assignmentId).then((result) => {
      const mediaUrl = new URL(result.audio_url, window.location.origin);
      if (mediaUrl.protocol !== "https:" && mediaUrl.origin !== window.location.origin) throw new Error("The audio service returned an insecure playback link.");
      if (active) {
        setWorkspace(result);
        setDrafts(Object.fromEntries(result.segments.map((segment) => [segment.segment_id, segment.text])));
        setTagType(result.sensitive_tag_types[0] ?? "");
      }
    }).catch((cause) => { if (active) setError(cause instanceof ApiError && cause.status === 404 ? "This workspace service is not connected yet." : cause instanceof Error ? cause.message : "The transcript workspace could not be loaded."); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [assignmentId]);

  const activeSegmentId = useMemo(() => {
    const timeMs = activeTime * 1000;
    return workspace?.segments.find((segment) => timeMs >= segment.start_ms && timeMs <= segment.end_ms)?.segment_id ?? "";
  }, [activeTime, workspace]);

  const saveSegment = useCallback(async (segment: WorkerSegment) => {
    const text = drafts[segment.segment_id] ?? segment.text;
    setBusySegment(segment.segment_id); setError(""); setNotice("");
    try {
      const result = await saveWorkerSegment(workspace!.job_id, segment, text);
      setWorkspace((current) => current ? { ...current, segments: current.segments.map((item) => item.segment_id === segment.segment_id ? result.segment : item) } : current);
      setDrafts((current) => ({ ...current, [segment.segment_id]: result.segment.text }));
      setDirtyIds((current) => current.filter((id) => id !== segment.segment_id));
      setNotice(`Saved ${segment.speaker_label} at ${formatTime(segment.start_ms)}.`);
      return true;
    } catch (cause) {
      setError(cause instanceof ApiError && cause.status === 409 ? "This segment changed elsewhere. Reload the workspace before saving again." : "The segment could not be saved.");
      return false;
    } finally { setBusySegment(""); }
  }, [drafts, workspace]);

  async function addTag() {
    if (!workspace || !selection || !tagType) return;
    setError(""); setNotice("");
    try {
      const result = await addWorkerSensitiveTag(workspace.job_id, selection.segmentId, { start_offset: selection.start, end_offset: selection.end, tag_type: tagType });
      setTags((current) => [...current, { id: result.tag_id, segmentId: selection.segmentId, start: selection.start, end: selection.end, tagType }]);
      setNotice(`Sensitive tag ${tagType} saved. The transcript text was not changed.`);
      setSelection(null);
    } catch { setError("The sensitive-data tag could not be saved."); }
  }

  async function submitToQa() {
    if (!workspace) return;
    const dirty = workspace.segments.filter((segment) => dirtyIds.includes(segment.segment_id));
    setSubmitting(true); setError(""); setNotice("");
    for (const segment of dirty) {
      const saved = await saveSegment(segment);
      if (!saved) { setSubmitting(false); return; }
    }
    try {
      const result = await submitWorkerJobToQa(workspace.job_id);
      setNotice(`Submitted to QA. Current status: ${result.status}.`);
    } catch { setError("The work could not be submitted to QA. Check that all required segments are complete."); }
    finally { setSubmitting(false); }
  }

  async function saveAllSegments() {
    if (!workspace) return;
    setError("");
    const dirty = workspace.segments.filter((segment) => dirtyIds.includes(segment.segment_id));
    for (const segment of dirty) {
      const saved = await saveSegment(segment);
      if (!saved) return;
    }
  }

  if (loading) return <Card><p className="flex items-center justify-center gap-2 py-12 text-sm text-muted"><LoaderCircle className="size-4 animate-spin" />Loading assigned transcript…</p></Card>;
  if (!workspace) return <Card><p role="alert" className="rounded-lg border border-warning/30 bg-warning-tint p-4 text-sm text-warning-ink">{error || "Choose an assignment from your queue to open the editor."}</p></Card>;

  const dirtyCount = dirtyIds.length;
  return <div className="grid gap-6 xl:grid-cols-[1fr_320px]">
    <div className="space-y-6">
      <Card><div className="flex flex-wrap items-center justify-between gap-3"><div><p className="eyebrow">Recording</p><p className="mt-1 text-sm font-semibold text-navy">{workspace.assignment.order_id} · {workspace.assignment.matter_name}</p></div><span className="font-mono text-xs text-muted">{formatTime(activeTime * 1000)}</span></div><audio ref={audioRef} controls preload="metadata" src={workspace.audio_url} onTimeUpdate={(event) => setActiveTime(event.currentTarget.currentTime)} onError={() => setError("Audio playback failed. Refresh this workspace to request a new secure playback link.")} className="mt-4 w-full" /></Card>
      <Card><CardTitle action={<div className="flex flex-wrap gap-2"><button type="button" disabled={busySegment !== "" || dirtyCount === 0} onClick={() => void saveAllSegments()} className="inline-flex items-center gap-2 rounded-btn border border-line px-3 py-2 text-xs font-semibold text-navy disabled:opacity-50"><Save className="size-4" />{busySegment ? "Saving…" : dirtyCount ? `Save changes (${dirtyCount})` : "Saved"}</button><button type="button" disabled={submitting || busySegment !== "" || dirtyCount > 0} onClick={() => void submitToQa()} className="inline-flex items-center gap-2 rounded-btn bg-amber px-3 py-2 text-xs font-semibold text-on-accent disabled:opacity-50"><Send className="size-4" />{submitting ? "Submitting…" : "Submit to QA"}</button></div>}>Transcript editor</CardTitle>
        <p className="mb-4 text-sm leading-6 text-muted">Verify every segment against the recording. Low-confidence lines are highlighted. Edits save to the server with a version check.</p>
        {error && <p role="alert" className="mb-3 rounded-lg border border-error/30 bg-error-tint px-4 py-3 text-sm text-error">{error}</p>}{notice && <p role="status" className="mb-3 rounded-lg border border-green/30 bg-success-tint px-4 py-3 text-sm text-navy-soft">{notice}</p>}
        <ol className="divide-y divide-line-neutral">{workspace.segments.map((segment) => {
          const text = drafts[segment.segment_id] ?? segment.text;
          const lowConfidence = segment.confidence !== null && segment.confidence < 0.85;
          const segmentTags = tags.filter((tag) => tag.segmentId === segment.segment_id);
          return <li key={segment.segment_id} className={`grid gap-3 py-4 md:grid-cols-[88px_130px_1fr] ${activeSegmentId === segment.segment_id ? "rounded-lg bg-info-tint/50 px-2" : lowConfidence ? "bg-warning-tint/40" : ""}`}>
            <button type="button" onClick={() => { if (audioRef.current) audioRef.current.currentTime = segment.start_ms / 1000; }} className="text-left font-mono text-xs text-violet hover:underline">{formatTime(segment.start_ms)}</button>
            <select aria-label={`Speaker for segment ${segment.segment_id}`} value={segment.speaker_id ?? ""} onChange={(event) => { const value = event.target.value || null; setWorkspace((current) => current ? { ...current, segments: current.segments.map((item) => item.segment_id === segment.segment_id ? { ...item, speaker_id: value, speaker_label: current.speakers.find((speaker) => speaker.speaker_id === value)?.label ?? item.speaker_label } : item) } : current); setDirtyIds((current) => current.includes(segment.segment_id) ? current : [...current, segment.segment_id]); }} className="h-9 rounded-btn border border-line bg-white px-2 text-xs font-semibold text-navy"><option value="">{segment.speaker_label}</option>{workspace.speakers.map((speaker) => <option key={speaker.speaker_id} value={speaker.speaker_id}>{speaker.label}</option>)}</select>
            <div><textarea aria-label={`Transcript segment ${segment.segment_id}`} value={text} rows={Math.max(2, Math.ceil(text.length / 90))} onChange={(event) => { setDrafts((current) => ({ ...current, [segment.segment_id]: event.target.value })); setDirtyIds((current) => current.includes(segment.segment_id) ? current : [...current, segment.segment_id]); }} onSelect={(event) => { const target = event.currentTarget; setSelection(target.selectionStart < target.selectionEnd ? { segmentId: segment.segment_id, start: target.selectionStart, end: target.selectionEnd } : null); }} className={`w-full resize-y rounded-lg border bg-white p-3 text-sm leading-6 text-navy-soft outline-none focus:border-[#2563eb] focus:ring-2 focus:ring-[#bfdbfe] ${lowConfidence ? "border-warning/50" : "border-line"}`} />{lowConfidence && <span className="mt-1 text-xs font-semibold text-warning-ink">Low confidence · {Math.round(segment.confidence! * 100)}%</span>}{segmentTags.length > 0 && <div className="mt-2 flex flex-wrap gap-1">{segmentTags.map((tag) => <Badge key={tag.id} tone="error">{tag.tagType} · chars {tag.start}–{tag.end}</Badge>)}</div>}</div>
          </li>;
        })}</ol>
        {workspace.segments.length === 0 && <p className="py-8 text-center text-sm text-muted">This assignment has no transcript segments yet.</p>}
      </Card>
    </div>
    <aside className="space-y-6"><Card><CardTitle>Order details</CardTitle><dl className="grid grid-cols-2 gap-y-2 text-sm"><dt className="text-muted">Format</dt><dd className="text-navy">{workspace.transcript_type}</dd><dt className="text-muted">Verbatim</dt><dd className="text-navy">{workspace.verbatim_style}</dd><dt className="text-muted">Certified</dt><dd className="text-navy">{workspace.certified ? "Yes" : "No"}</dd><dt className="text-muted">Due</dt><dd className="text-navy">{new Date(workspace.assignment.due_at).toLocaleString()}</dd></dl></Card>
      <Card><CardTitle>Sensitive data tagging</CardTitle><p className="mb-3 text-xs leading-5 text-muted">Select text in a saved segment, choose a tag type, then save its offsets. The selected text is not sent with the tag request.</p><select value={tagType} onChange={(event) => setTagType(event.target.value)} className="h-10 w-full rounded-btn border border-line bg-white px-3 text-sm" aria-label="Sensitive tag type"><option value="">Choose tag type</option>{workspace.sensitive_tag_types.map((type) => <option key={type} value={type}>{type}</option>)}</select><button type="button" disabled={!selection || !tagType || dirtyIds.includes(selection?.segmentId ?? "")} onClick={() => void addTag()} className="mt-3 inline-flex w-full items-center justify-center gap-2 rounded-btn border border-line px-3 py-2 text-sm font-semibold text-navy disabled:opacity-50"><ShieldAlert className="size-4" />{selection && dirtyIds.includes(selection.segmentId) ? "Save segment before tagging" : "Tag selected text"}</button>{selection && <p className="mt-2 text-xs text-muted">Selection: characters {selection.start}–{selection.end}</p>}</Card>
      <Card><CardTitle>Case glossary</CardTitle>{workspace.glossary.length === 0 ? <p className="text-sm text-muted">No approved matter terms were returned.</p> : <ul className="space-y-3">{workspace.glossary.map((term) => <li key={term.term_id}><p className="text-sm font-semibold text-navy">{term.term}</p>{term.definition && <p className="mt-1 text-xs leading-5 text-muted">{term.definition}</p>}</li>)}</ul>}</Card>
    </aside>
  </div>;
}

function formatTime(milliseconds: number) {
  const total = Math.max(0, Math.floor(milliseconds / 1000));
  return `${String(Math.floor(total / 3600)).padStart(2, "0")}:${String(Math.floor(total / 60) % 60).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
}
