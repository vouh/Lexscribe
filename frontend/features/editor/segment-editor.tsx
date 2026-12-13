"use client";

import { memo, useEffect, useRef, useState } from "react";
import { EditorContent, useEditor, type Editor } from "@tiptap/react";
import Document from "@tiptap/extension-document";
import Paragraph from "@tiptap/extension-paragraph";
import Text from "@tiptap/extension-text";
import { Placeholder, UndoRedo } from "@tiptap/extensions";
import { Check, Flag } from "lucide-react";
import { errorMessage, errorStatus } from "@/lib/api/worker";
import type { Segment, SegmentPatch, Speaker } from "@/lib/api/worker-types";
import { cn } from "@/lib/utils";
import { SensitiveTagHighlight } from "./sensitive-tags";
import { formatMs } from "./time";

const AUTOSAVE_MS = 800;

export type SaveState = "idle" | "saving" | "saved" | "error" | "conflict";

const toDoc = (text: string) => ({
  type: "doc",
  content: [{ type: "paragraph", content: text ? [{ type: "text", text }] : [] }],
});

type Props = {
  segment: Segment;
  speakers: Speaker[];
  editable: boolean;
  playing: boolean;
  threshold: number;
  onSeek: (ms: number) => void;
  onFocusEditor: (editor: Editor, segmentId: string) => void;
  save: (id: string, patch: SegmentPatch) => Promise<Segment>;
  onSaved: (segment: Segment) => void;
  onSaveState: (id: string, state: SaveState) => void;
};

/** One speaker turn: timestamp, speaker, Tiptap text, verify/flag controls, debounced autosave. */
export const SegmentEditor = memo(function SegmentEditor({
  segment,
  speakers,
  editable,
  playing,
  threshold,
  onSeek,
  onFocusEditor,
  save,
  onSaved,
  onSaveState,
}: Props) {
  const version = useRef(segment.version);
  const savedText = useRef(segment.text);
  // Saves for one segment run one after another so each carries the latest version.
  const queue = useRef<Promise<void>>(Promise.resolve());
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const [state, setState] = useState<SaveState>("idle");
  const [error, setError] = useState<string | null>(null);
  const [flagOpen, setFlagOpen] = useState(false);
  const [flagNote, setFlagNote] = useState(segment.flag_note ?? "");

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
        class: "outline-none text-[15px] leading-relaxed text-navy-soft min-h-6",
        "aria-label": `Segment ${segment.segment_index + 1} text`,
      },
    },
    onFocus: ({ editor }) => onFocusEditor(editor, segment.id),
    onUpdate: ({ editor }) => {
      clearTimeout(timer.current);
      timer.current = setTimeout(() => {
        persist(() => {
          const text = editor.getText();
          return text === savedText.current ? null : { text };
        });
      }, AUTOSAVE_MS);
    },
  });

  useEffect(() => () => clearTimeout(timer.current), []);

  const low = segment.confidence !== null && segment.confidence < threshold;

  return (
    <li
      id={`seg-${segment.id}`}
      className={cn(
        "grid grid-cols-[76px_1fr] gap-x-3 gap-y-1 border-l-4 py-3 pl-2 pr-1 sm:grid-cols-[76px_150px_1fr_auto]",
        playing ? "border-amber bg-cream/70" : "border-transparent",
        low && segment.review_status === "pending" && "bg-warning-tint/50",
      )}
    >
      <button
        type="button"
        onClick={() => onSeek(segment.start_ms)}
        className="text-left font-mono text-xs text-violet hover:underline"
        title="Play from here"
      >
        {formatMs(segment.start_ms)}
      </button>

      <select
        aria-label={`Speaker for segment ${segment.segment_index + 1}`}
        disabled={!editable}
        value={segment.speaker_id ?? ""}
        onChange={(e) => persist(() => ({ speaker_id: e.target.value || null }))}
        className="truncate rounded-btn border border-transparent bg-transparent py-0.5 text-sm font-semibold text-navy hover:border-line disabled:opacity-100"
      >
        <option value="">Unknown speaker</option>
        {speakers.map((s) => (
          <option key={s.id} value={s.id}>
            {s.display_name ?? `Speaker ${s.label}`}
          </option>
        ))}
      </select>

      <div className="col-span-2 sm:col-span-1">
        <EditorContent editor={editor} />
        {low && (
          <span className="text-xs font-semibold text-warning-ink">
            AI confidence {Math.round((segment.confidence ?? 0) * 100)}%
          </span>
        )}
        {segment.flagged && segment.flag_note && !flagOpen && (
          <p className="mt-1 text-xs text-terracotta">Flagged: {segment.flag_note}</p>
        )}
        {flagOpen && (
          <form
            className="mt-2 flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              persist(() => ({ flagged: true, flag_note: flagNote.trim() || null }));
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
          </form>
        )}
        {error && (
          <p role="alert" className="mt-1 text-xs text-error">
            {error}
          </p>
        )}
      </div>

      <div className="col-span-2 flex items-start justify-end gap-1 sm:col-span-1">
        <span className="sr-only" aria-live="polite">
          {state === "saving" ? "Saving" : state === "saved" ? "Saved" : ""}
        </span>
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
          onClick={() => (segment.flagged ? persist(() => ({ flagged: false, flag_note: null })) : setFlagOpen((o) => !o))}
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
      </div>
    </li>
  );
});
