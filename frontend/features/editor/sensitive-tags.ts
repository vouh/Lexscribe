/**
 * Inline sensitive-data markers, written into the verbatim text as {{SENS:TYPE}}.
 * Tag, never delete: the words stay; the backend harvester builds the page:line index on submit.
 * Codes must match backend/app/models/enums.py SensitiveTagType.
 */

import { Extension } from "@tiptap/core";
import { Plugin, PluginKey } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";

export const SENSITIVE_TAGS = [
  { code: "SSN", label: "Social Security no." },
  { code: "DL", label: "Driver's licence" },
  { code: "PASSPORT", label: "Passport" },
  { code: "TAXID", label: "Tax ID" },
  { code: "FINANCIAL", label: "Financial account" },
  { code: "DOB", label: "Date of birth" },
  { code: "ADDRESS", label: "Home address" },
  { code: "MINOR", label: "Minor's identity" },
  { code: "OTHER", label: "Other sensitive" },
] as const;

export type SensitiveCode = (typeof SENSITIVE_TAGS)[number]["code"];

export const tagMarkup = (code: SensitiveCode) => `{{SENS:${code}}}`;
export const wrapSensitiveSelection = (editor: import("@tiptap/react").Editor, code: SensitiveCode) => {
  const { from, to } = editor.state.selection;
  const selected = editor.state.doc.textBetween(from, to, " ");
  const opening = tagMarkup(code);
  editor.chain().focus().insertContent(opening + selected + "{{/SENS}}")
    .setTextSelection(from + opening.length + selected.length).run();
};

export const TAG_RE = /\{\{SENS:([A-Z_]+)\}\}/g;
const VALID = new Set<string>(SENSITIVE_TAGS.map((t) => t.code));

const LABEL_BY_CODE = Object.fromEntries(SENSITIVE_TAGS.map((t) => [t.code, t.label])) as Record<
  string,
  string
>;

export type FoundSensitiveTag = {
  code: string;
  label: string;
  markup: string;
  index: number;
};

/** All {{SENS:…}} markers in a string, in order. */
export function findSensitiveTags(text: string): FoundSensitiveTag[] {
  const found: FoundSensitiveTag[] = [];
  for (const m of text.matchAll(TAG_RE)) {
    const code = m[1] ?? "";
    found.push({
      code,
      label: LABEL_BY_CODE[code] ?? code,
      markup: m[0],
      index: m.index ?? 0,
    });
  }
  return found;
}

/** Highlights markers in the editor; unknown codes are shown as errors (the backend rejects them). */
export const SensitiveTagHighlight = Extension.create({
  name: "sensitiveTagHighlight",
  addProseMirrorPlugins() {
    return [
      new Plugin({
        key: new PluginKey("sensitiveTagHighlight"),
        props: {
          decorations(state) {
            const decos: Decoration[] = [];
            state.doc.descendants((node, pos) => {
              if (!node.isText || !node.text) return;
              for (const m of node.text.matchAll(TAG_RE)) {
                const from = pos + (m.index ?? 0);
                decos.push(
                  Decoration.inline(from, from + m[0].length, {
                    class: VALID.has(m[1])
                      ? "rounded bg-error-tint px-0.5 font-semibold text-error"
                      : "rounded bg-error-tint px-0.5 font-semibold text-error underline decoration-wavy",
                    title: VALID.has(m[1]) ? `Sensitive: ${m[1]}` : `Unknown tag type ${m[1]}`,
                  }),
                );
              }
            });
            return DecorationSet.create(state.doc, decos);
          },
        },
      }),
    ];
  },
});
