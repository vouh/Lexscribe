"use client";

import { memo, useEffect, useMemo, useRef, useState } from "react";
import { EditorContent, useEditor, type Editor } from "@tiptap/react";
import Document from "@tiptap/extension-document";
import Paragraph from "@tiptap/extension-paragraph";
import Text from "@tiptap/extension-text";
import { Placeholder, UndoRedo } from "@tiptap/extensions";
import { Check, Scissors, Eye, Flag, ShieldAlert, Trash2, X } from "lucide-react";
import { useConfirm } from "@/components/ui/confirm-modal-provider";
import { Button } from "@/components/ui/primitives";
import { errorMessage, errorStatus } from "@/lib/api/worker";
import type { Media, Segment, SegmentPatch, Speaker, TranscriptType } from "@/lib/api/worker-types";
import { cn } from "@/lib/utils";
import {
  findSensitiveTags,
  SENSITIVE_TAGS,
  SensitiveTagHighlight,
  wrapSensitiveSelection,
  type SensitiveCode,
} from "./sensitive-tags";
import { SegmentTimingModal } from "./segment-timing-modal";
import { formatMs } from "./time";

const AUTOSAVE_MS = 800;


export type SaveState = "idle" | "saving" | "saved" | "error" | "conflict";

const toDoc = (text: string) => ({
  type: "doc",
  content: [{ type: "paragraph", content: text ? [{ type: "text", text }] : [] }],
});

type Props = {
  glossaryTerms?: string[];
  actionPhrases?: Record<string,string>;
  snippets?: {label:string;text:string}[];
  segment: Segment;
  speakers: Speaker[];
  editable: boolean;
  playing: boolean;
  threshold: number;
  transcriptType: TranscriptType;
  media: Media;
  onSeek: (ms: number) => void;
  onPauseMain?: () => void;
  onFocusEditor: (editor: Editor, segmentId: string) => void;
  save: (id: string, patch: SegmentPatch) => Promise<Segment>;
  onSaved: (segment: Segment) => void;
  onSaveState: (id: string, state: SaveState) => void;
  onDelete?: (segmentId: string) => void;
  onSplit?: (segment: Segment, at: number, offset: number) => Promise<void>;
};

/** One speaker turn: timestamp, speaker, Tiptap text, verify/flag controls, debounced autosave. */
export const SegmentEditor = memo(function SegmentEditor({
  glossaryTerms = [],
  actionPhrases: ACTIONS = {},
  snippets = [],
  segment,
  speakers,
  editable,
  playing,
  threshold,
  transcriptType,
  media,
  onSeek,
  onPauseMain,
  onFocusEditor,
  save,
  onSaved,
  onSaveState,
  onDelete,
  onSplit,
}: Props) {
  const confirm = useConfirm();
  const version = useRef(segment.version);
  useEffect(() => { version.current = Math.max(version.current, segment.version); }, [segment.version]);
  const savedText = useRef(segment.text);
  // Saves for one segment run one after another so each carries the latest version.
  const queue = useRef<Promise<void>>(Promise.resolve());
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const [state, setState] = useState<SaveState>("idle");
  const [error, setError] = useState<string | null>(null);
  const [flagOpen, setFlagOpen] = useState(false);
  const [flagNote, setFlagNote] = useState(segment.flag_note ?? "");
  const [critical, setCritical] = useState(false);
  const [tagModalOpen, setTagModalOpen] = useState(false);
  const [timingOpen, setTimingOpen] = useState(false);
  const [splitOpen, setSplitOpen] = useState(false);
  const [splitTime, setSplitTime] = useState(0);
  const [splitOffset, setSplitOffset] = useState(0);
  const previousType = useRef(segment.segment_type);
  const [tagType, setTagType] = useState<SensitiveCode>("OTHER");
  const [liveText, setLiveText] = useState(segment.text);

  const setSaveState = (s: SaveState) => {
    setState(s);
    onSaveState(segment.id, s);
  };

  /** Queue a save. `makePatch` runs when the save starts, so text saves send the newest text. */
  function persist(makePatch: () => Omit<SegmentPatch, "version"> | null) {
    queue.current = queue.current.then(async () => {
      const patch = makePatch();
      if (!patch) return;
      setSaveState("saving");
      setError(null);
      try {
        const updated = await save(segment.id, { ...patch, version: version.current });
        version.current = updated.version;
        savedText.current = updated.text;
        onSaved(updated);
        setSaveState("saved");
      } catch (e) {
        if (errorStatus(e) === 409) {
          setSaveState("conflict");
          setError("This segment changed elsewhere. Reload the page to get the latest version.");
        } else {
          setSaveState("error");
          setError(errorMessage(e));
        }
      }
    });
  }

  const editor = useEditor({
    extensions: [
      Document,
      Paragraph,
      Text,
      UndoRedo,
      Placeholder.configure({
        placeholder: "Type what is said…",
        emptyNodeClass:
          "before:pointer-events-none before:float-left before:h-0 before:text-muted before:content-[attr(data-placeholder)]",
      }),
      SensitiveTagHighlight,
    ],
    content: toDoc(segment.text),
    editable,
    immediatelyRender: false,
    editorProps: {
      attributes: {
        class:
          "outline-none w-full min-h-[3.25rem] rounded-btn border border-line bg-bg px-3 py-2.5 text-base leading-relaxed text-navy focus:border-amber focus:ring-1 focus:ring-amber/40",
        "aria-label": `Segment ${segment.segment_index + 1} text`,
      },
    },
    onFocus: ({ editor }) => onFocusEditor(editor, segment.id),
    onUpdate: ({ editor }) => {
      const text = editor.getText();
      setLiveText(text);
      clearTimeout(timer.current);
      timer.current = setTimeout(() => {
        persist(() => (text === savedText.current ? null : { text }));
      }, AUTOSAVE_MS);
    },
  });

  useEffect(() => {
    if (editor && previousType.current !== segment.segment_type) {
      editor.commands.setContent(toDoc(segment.text), { emitUpdate: false });
      setLiveText(segment.text);
      previousType.current = segment.segment_type;
    }
  }, [editor, segment.segment_type, segment.text]);

  useEffect(() => {
    if (editor && segment.text !== savedText.current && liveText === savedText.current && state !== "saving") {
      editor.commands.setContent(toDoc(segment.text), { emitUpdate: false });
      savedText.current = segment.text;
      setLiveText(segment.text);
    }
  }, [editor, segment.text, liveText, state]);

  useEffect(() => () => clearTimeout(timer.current), []);

  useEffect(() => {
    if (!tagModalOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setTagModalOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [tagModalOpen]);

  function insertIntoSegment(text: string) {
    if (!editor || editor.isDestroyed || !editable) return;
    editor.chain().focus().insertContent(text).run();
  }

  const low = segment.confidence !== null && segment.confidence < threshold;
  const tagsInSegment = useMemo(() => findSensitiveTags(liveText), [liveText]);
  const cursor = editor?.state.selection.from ?? 1;
  const preceding = editor?.state.doc.textBetween(1, cursor, " ") ?? "";
  const typed = preceding.match(/[\p{L}\p{N}'-]+$/u)?.[0] ?? "";
  const suggestions = typed.length >= 2 ? glossaryTerms.filter(term =>
    term.toLocaleLowerCase().startsWith(typed.toLocaleLowerCase()) && term !== typed).slice(0,5) : [];
  const clip = media.recordings?.find((r,i,all) => segment.start_ms >= r.offset_ms &&
    (i === all.length - 1 || segment.start_ms < all[i+1].offset_ms));
  const clipOffset = clip?.offset_ms ?? 0;
  const clipMedia: Media = clip ? { ...clip, reason: media.reason } : media;

  return (
    <li
      id={`seg-${segment.id}`}
      className={cn(
        "space-y-2 border-l-4 px-4 py-4",
        playing ? "border-amber bg-cream/60" : "border-transparent",
        low && segment.review_status === "pending" && "bg-warning-tint/40",
      )}
    >
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => setTimingOpen(true)}
          className="font-mono text-xs font-semibold text-violet hover:underline"
          title="Open segment audio and edit start/end times"
        >
          {formatMs(segment.start_ms)}
          <span className="text-muted"> – </span>
          {formatMs(Math.max(segment.end_ms, segment.start_ms))}
        </button>
        <select
          aria-label="Segment type"
          disabled={!editable}
          value={segment.segment_type}
          onChange={(e) => persist(() => ({
            segment_type: e.target.value as "dialogue" | "action",
            action_category: null,
          }))}
          className="rounded-btn border border-line bg-surface px-2 py-1 text-sm text-navy"
        >
          <option value="dialogue">Dialogue</option>
          <option value="action">Action</option>
        </select>
        {segment.segment_type === "dialogue" && <select
          aria-label={`Speaker for segment ${segment.segment_index + 1}`}
          disabled={!editable}
          value={segment.speaker_id ?? ""}
          onChange={(e) => persist(() => ({ speaker_id: e.target.value || null }))}
          className="rounded-btn border border-line bg-surface px-2 py-1 text-sm font-semibold text-navy disabled:opacity-100"
        >
          <option value="">— Select speaker —</option>
          {speakers.map((s) => {
            const named = (s.display_name || "").trim();
            return (
              <option key={s.id} value={s.id}>
                {named || `Unnamed (${s.label})`}
              </option>
            );
          })}
        </select>}
        <div className="ml-auto flex items-center gap-1">
          <span className="sr-only" aria-live="polite">
            {state === "saving" ? "Saving" : state === "saved" ? "Saved" : ""}
          </span>
          <button
            type="button"
            onClick={() => {
              onFocusEditor(editor!, segment.id);
              setTagModalOpen(true);
            }}
            title="Tags & markers for this segment"
            className={cn(
              "relative grid size-8 place-items-center rounded-btn border",
              tagsInSegment.length > 0
                ? "border-terracotta/40 bg-error-tint text-terracotta"
                : "border-line text-muted hover:text-navy",
            )}
          >
            <Eye className="size-4" />
            {tagsInSegment.length > 0 && (
              <span className="absolute -right-1 -top-1 grid min-w-4 place-items-center rounded-full bg-terracotta px-1 text-[9px] font-bold text-white">
                {tagsInSegment.length}
              </span>
            )}
            <span className="sr-only">Tags and markers</span>
          </button>
          <button
            type="button"
            disabled={!editable}
            onClick={() => persist(() => ({ verified: segment.review_status === "pending" }))}
            aria-pressed={segment.review_status !== "pending"}
            title={segment.review_status === "pending" ? "Mark verified against the audio" : "Checked"}
            className={cn(
              "grid size-8 place-items-center rounded-btn border",
              segment.review_status === "pending"
                ? "border-line text-muted hover:text-green"
                : "border-green/40 bg-success-tint text-success-ink",
            )}
          >
            <Check className="size-4" />
            <span className="sr-only">Verified</span>
          </button>
          <button
            type="button"
            disabled={!editable}
            onClick={() => (segment.flagged ? persist(() => ({ flagged: false, critical: false, flag_note: null })) : setFlagOpen((o) => !o))}
            aria-pressed={segment.flagged}
            title={segment.flagged ? "Remove flag" : "Flag for the reviewer"}
            className={cn(
              "grid size-8 place-items-center rounded-btn border",
              segment.flagged ? "border-terracotta/40 bg-error-tint text-terracotta" : "border-line text-muted hover:text-terracotta",
            )}
          >
            <Flag className="size-4" />
            <span className="sr-only">Flag</span>
          </button>
          {onDelete && (
            <button
              type="button"
              disabled={!editable}
              onClick={() => {
                void confirm({
                  title: "Delete segment?",
                  message: "This removes the segment from the transcript. This cannot be undone from the editor.",
                  confirmLabel: "Delete",
                  cancelLabel: "Cancel",
                  tone: "danger",
                }).then((ok) => {
                  if (ok) onDelete(segment.id);
                });
              }}
              title="Delete segment"
              className="grid size-8 place-items-center rounded-btn border border-line text-muted hover:border-terracotta/40 hover:bg-error-tint hover:text-terracotta"
            >
              <Trash2 className="size-4" />
              <span className="sr-only">Delete segment</span>
            </button>
          )}
          {onSplit && segment.segment_type === "dialogue" && (
            <button type="button" disabled={!editable || liveText !== savedText.current || state === "saving"}
              title="Split at cursor" className="grid size-8 place-items-center rounded-btn border border-line text-muted"
              onClick={() => {
                setSplitTime(Math.round((segment.start_ms + segment.end_ms) / 2) / 1000);
                setSplitOffset(editor ? editor.state.doc.textBetween(1, editor.state.selection.from, " ").length : 0);
                setSplitOpen(true);
              }}><Scissors className="size-4" /><span className="sr-only">Split segment</span></button>
          )}
        </div>
      </div>

      {segment.timing_estimated && <p className="text-xs text-terracotta">Timing needs manual alignment. Open the timestamp to set the boundaries.</p>}
      {segment.segment_type === "dialogue" && transcriptType !== "plain_verbatim" && (
        <select aria-label="Dialogue format" disabled={!editable} value={segment.dialogue_role ?? "colloquy"}
          onChange={(e) => persist(() => ({ dialogue_role: e.target.value as "Q" | "A" | "colloquy" }))}
          className="rounded-btn border border-line bg-surface px-2 py-1 text-xs text-navy">
          <option value="colloquy">Colloquy</option><option value="Q">Q.</option><option value="A">A.</option>
        </select>
      )}
      {segment.segment_type === "action" && (
        <select
          aria-label="Action phrase"
          disabled={!editable}
          value={segment.action_category ?? ""}
          onChange={(e) => {
            const category = e.target.value;
            const phrase = ACTIONS[category] ?? "";
            if (phrase && editor) {
              editor.commands.setContent(toDoc(phrase), { emitUpdate: false });
              setLiveText(phrase);
            }
            persist(() => ({ action_category: category || null, ...(phrase ? { text: phrase } : {}) }));
          }}
          className="rounded-btn border border-line bg-surface px-2 py-1 text-sm text-navy"
        >
          <option value="">Choose an action phrase</option>
          {Object.entries(ACTIONS).map(([key, phrase]) => (
            <option key={key} value={key}>{phrase || "Other action"}</option>
          ))}
        </select>
      )}
      <EditorContent editor={editor} className="block w-full [&_.tiptap]:w-full [&_.ProseMirror]:w-full" />
      {editable && suggestions.length > 0 && <div aria-label="Glossary suggestions" className="flex flex-wrap gap-2 text-xs text-violet">
        {suggestions.map(term=><button key={term} type="button" className="rounded-btn border border-line px-2 py-1"
          onClick={()=>editor?.chain().focus().insertContentAt({from:cursor-typed.length,to:cursor},term).run()}>{term}</button>)}
      </div>}
      {low && (
        <span className="text-xs font-semibold text-warning-ink">
          AI confidence {Math.round((segment.confidence ?? 0) * 100)}%
        </span>
      )}
      {segment.flagged && segment.flag_note && !flagOpen && (
        <p className="text-xs text-terracotta">{segment.critical ? "Critical flag" : "Flagged"}: {segment.flag_note}</p>
      )}
      {flagOpen && (
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            persist(() => ({ flagged: true, critical, flag_note: flagNote.trim() || null }));
            setFlagOpen(false);
          }}
        >
          <input
            autoFocus
            value={flagNote}
            onChange={(e) => setFlagNote(e.target.value)}
            placeholder="What is uncertain? (speaker, unintelligible words…)"
            className="flex-1 rounded-btn border border-line bg-surface px-2 py-1 text-sm"
          />
          <button type="submit" className="text-sm font-semibold text-violet">
            Flag
          </button>
          <label className="flex items-center gap-1 text-xs"><input type="checkbox" checked={critical}
            onChange={(e) => setCritical(e.target.checked)} /> Critical</label>
        </form>
      )}
      {error && (
        <p role="alert" className="text-xs text-error">
          {error}
        </p>
      )}

      <SegmentTimingModal
        open={timingOpen}
        onClose={() => setTimingOpen(false)}
        media={clipMedia}
        startMs={Math.max(0, segment.start_ms - clipOffset)}
        endMs={Math.min(segment.end_ms - clipOffset, (clipMedia.duration_seconds ?? Infinity) * 1000)}
        editable={editable}
        segmentLabel={`Segment ${segment.segment_index + 1}`}
        onPauseMain={onPauseMain}
        onSave={(start, end) => {
            persist(() => ({ start_ms: start + clipOffset, end_ms: end + clipOffset }));
            onSeek(start + clipOffset);
        }}
      />
      {splitOpen && <div role="dialog" aria-modal="true" aria-label="Split segment"
        className="fixed inset-0 z-[110] grid place-items-center bg-navy/55 p-4">
        <form className="w-full max-w-sm space-y-3 rounded-card bg-surface p-5 text-navy shadow-lg"
          onSubmit={async (e) => {
            e.preventDefault();
            try {
              await onSplit?.(segment, Math.round(splitTime * 1000), splitOffset);
              setSplitOpen(false);
            } catch (err) { setError(errorMessage(err)); }
          }}>
          <h3 className="font-semibold">Split segment</h3>
          <label className="block text-sm">Audio time in seconds
            <input type="number" step="0.001" value={splitTime} onChange={(e) => setSplitTime(Number(e.target.value))}
              className="mt-1 w-full rounded-btn border border-line bg-bg p-2" />
          </label>
          <label className="block text-sm">Text position
            <input type="range" min={0} max={liveText.length} value={splitOffset}
              onChange={(e) => setSplitOffset(Number(e.target.value))} className="w-full" />
          </label>
          <p className="break-words text-sm">{liveText.slice(0, splitOffset)} <strong>│</strong> {liveText.slice(splitOffset)}</p>
          <div className="flex justify-end gap-3">
            <button type="button" onClick={() => setSplitOpen(false)}>Cancel</button>
            <Button type="submit">Split</Button>
          </div>
        </form>
      </div>}

      {tagModalOpen && (
        <div
          className="fixed inset-0 z-[110] grid place-items-center bg-navy/55 p-4 backdrop-blur-sm"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setTagModalOpen(false);
          }}
        >
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby={`seg-tag-title-${segment.id}`}
            className="flex max-h-[85vh] w-full max-w-lg flex-col overflow-hidden rounded-card border border-line bg-surface shadow-2xl"
          >
            <div className="flex items-start justify-between gap-3 border-b border-line-neutral px-4 py-3">
              <div>
                <h2 id={`seg-tag-title-${segment.id}`} className="font-display text-lg font-semibold text-navy">
                  Tags & markers
                </h2>
                <p className="mt-1 text-xs text-muted">
                  Segment {segment.segment_index + 1} · {formatMs(segment.start_ms)} –{" "}
                  {formatMs(Math.max(segment.end_ms, segment.start_ms))}
                </p>
              </div>
              <button
                type="button"
                aria-label="Close"
                onClick={() => setTagModalOpen(false)}
                className="rounded-full p-2 text-muted hover:bg-cream hover:text-navy"
              >
                <X className="size-4" />
              </button>
            </div>

            <div className="min-h-0 flex-1 space-y-5 overflow-y-auto p-4">
              <section className="space-y-2">
                <h3 className="flex items-center gap-2 text-sm font-semibold text-navy">
                  <ShieldAlert className="size-4 text-terracotta" /> Mark sensitive
                </h3>
                <p className="text-xs text-muted">
                  Click in the segment text first, pick a type, then Insert. Words stay;{" "}
                  <code className="rounded bg-cream px-1">{"{{SENS:…}}"}</code> builds the index.
                </p>
                {editable ? (
                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      aria-label="Sensitive tag type"
                      value={tagType}
                      onChange={(e) => setTagType(e.target.value as SensitiveCode)}
                      className="min-w-0 flex-1 rounded-btn border border-line bg-surface px-2 py-1.5 text-sm text-navy"
                    >
                      {SENSITIVE_TAGS.map((tag) => (
                        <option key={tag.code} value={tag.code}>
                          {tag.label}
                        </option>
                      ))}
                    </select>
                    <Button
                      type="button"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => { if (editor) wrapSensitiveSelection(editor, tagType); }}
                    >
                      Insert tag
                    </Button>
                  </div>
                ) : (
                  <p className="text-sm text-muted">Read-only — viewing tags only.</p>
                )}
              </section>

              <section className="space-y-2 border-t border-line-neutral pt-4">
                <h3 className="text-sm font-semibold text-navy">Court / pause markers</h3>
                <p className="text-xs text-muted">Inserts at the cursor in this segment.</p>
                <div className="flex flex-wrap gap-1.5">
                  {snippets.map((snippet) => (
                    <button
                      key={snippet.label}
                      type="button"
                      disabled={!editable}
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => insertIntoSegment(snippet.text)}
                      title={snippet.text}
                      className="rounded-pill border border-line bg-cream px-2.5 py-1 text-[11px] font-semibold text-navy hover:bg-cream-2 disabled:opacity-50"
                    >
                      {snippet.label}
                    </button>
                  ))}
                </div>
              </section>

              <section className="space-y-2 border-t border-line-neutral pt-4">
                <h3 className="text-sm font-semibold text-navy">Tagged in this segment</h3>
                {tagsInSegment.length === 0 ? (
                  <p className="text-sm text-muted">Nothing tagged here yet.</p>
                ) : (
                  <ul className="space-y-1.5">
                    {tagsInSegment.map((tag, i) => (
                      <li
                        key={`${tag.markup}-${tag.index}-${i}`}
                        className="flex items-center justify-between gap-2 rounded-btn border border-line-neutral bg-cream/40 px-3 py-2 text-sm"
                      >
                        <span className="font-semibold text-navy">{tag.label}</span>
                        <code className="text-xs text-terracotta">{tag.markup}</code>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            </div>

            <div className="border-t border-line-neutral px-4 py-3">
              <Button type="button" className="w-full" onClick={() => setTagModalOpen(false)}>
                Save & close
              </Button>
            </div>
          </section>
        </div>
      )}
    </li>
  );
});
