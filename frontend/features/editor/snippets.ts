/**
 * Standard parentheticals and markers, inserted identically every time (Functional Spec §6).
 * The full controlled vocabulary will come from the versioned rule spec for the transcript type.
 */

import type { TranscriptType } from "@/lib/api/worker-types";

const common = [
  { label: "Interruption", text: " -- " },
  { label: "Inaudible", text: "(Inaudible.)" },
  { label: "Crosstalk", text: "(Simultaneous speakers.)" },
];

const court = [
  { label: "Off the record", text: "(Off the record.)" },
  { label: "Recess", text: "(Recess.)" },
  { label: "Pause", text: "(Pause in proceedings.)" },
  { label: "Witness sworn", text: "(Witness sworn.)" },
  { label: "Exhibit marked", text: "(Exhibit No. __ marked.)" },
];

export function snippetsFor(type: TranscriptType) {
  return type === "plain_verbatim" ? [...common, { label: "Laughter", text: "[laughter]" }] : [...court, ...common];
}
