import { api } from "./client";

export type FieldType = "line" | "text" | "date" | "check" | "speaker" | "certificate" | "appearances";
export type FormatField = { key: string; label: string; type: FieldType; hint: string; required: boolean };
export type FormatTemplate = { key: string; name: string; group: string; used_for: string; base: string; fields: FormatField[] };
export type Appearance = { side: string; text: string };
export type FormatDetails = Record<string, string | boolean | Appearance[] | undefined>;
export type FormatSettings = {
  version: string; details: FormatDetails; stamps: "off" | "periodic" | "speaker_change"; interval: number;
  reference_pages: boolean; headings: boolean;
};
export type FormatState = {
  templates: FormatTemplate[]; recommended: string; applied: string | null; settings: FormatSettings;
  speakers: string[]; stipulation: string; left_out: string[]; redacted: boolean; initials: boolean;
};
export type FormatPreview = { pages: { number: number; image: string }[]; total: number; missing: string[] };

const post = (body: unknown) => ({ method: "POST", body: JSON.stringify(body) });

export const formatsApi = {
  state: (orderId: string) => api<FormatState>(`/admin/orders/${orderId}/format`),
  preview: (orderId: string, settings: FormatSettings) => api<FormatPreview>(`/admin/orders/${orderId}/format/preview`, post(settings)),
  apply: (orderId: string, settings: FormatSettings) => api<{ id: string; version: number }>(`/admin/orders/${orderId}/format`, post(settings)),
};
