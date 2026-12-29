import { api, API_URL } from "./client";
import { openDocument } from "./production";

export type ResourceNote = {
  id: string; title: string; body: string; category: string; audience: "client" | "worker" | "social"; requires_acknowledgement?:boolean;
  link_url: string | null; sort_order: number; is_published: boolean;
  attachment_name: string | null; attachment_mime: string | null;
  attachment_size: number | null; attachment_status: string | null;
};
export type ResourceInput = Pick<ResourceNote, "title" | "body" | "category" | "audience" | "link_url" | "sort_order" | "is_published" | "requires_acknowledgement">;
const json = (body: unknown) => ({ body: JSON.stringify(body) });
const types: Record<string, string> = {
  pdf: "application/pdf", doc: "application/msword", docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", webp: "image/webp",
  mp3: "audio/mpeg", wav: "audio/wav", m4a: "audio/mp4", ogg: "audio/ogg",
};
export const RESOURCE_FILE_ACCEPT = Object.keys(types).map((extension) => `.${extension}`).join(",");
export function validateResourceFile(file: File) {
  const mime = types[file.name.split(".").pop()?.toLowerCase() ?? ""];
  if (!mime) throw new Error("Choose a Word, PDF, image or audio (MP3, WAV, M4A, OGG) file.");
  const limit = mime.startsWith("audio/") ? 50 : 10;
  if (!file.size) throw new Error("This file is empty.");
  if (file.size > limit * 1_000_000) throw new Error(`Choose a file of ${limit} MB or less.`);
  return mime;
}
/** Resources in this category show as cards of links. The first line of their text names the card. */
export const TEMPLATE_CATEGORY = "transcript templates";
/** PDF and Word files open on the page. Others are downloaded. */
export const opensOnPage = (note: ResourceNote) => note.attachment_status === "clean" && /pdf|wordprocessingml/.test(note.attachment_mime ?? "");

export const resourcesApi = {
  open: (audience: "client" | "worker" | "admin", note: ResourceNote) =>
    openDocument(`/${audience}/resources/${note.id}/view`, note.attachment_mime === "application/pdf" ? "resource.pdf" : "resource.docx"),
  list: (audience: "client" | "worker" | "admin") => api<ResourceNote[]>(`/${audience}/resources`),
  create: (body: ResourceInput) => api<ResourceNote>("/admin/resources", { method: "POST", ...json(body) }),
  update: (id: string, body: Partial<ResourceInput>) => api<ResourceNote>(`/admin/resources/${id}`, { method: "PATCH", ...json(body) }),
  remove: (id: string) => api(`/admin/resources/${id}`, { method: "DELETE" }),
  removeMany: (ids: string[]) => api("/admin/resources/delete", { method: "POST", ...json({ ids }) }),
  verify: (id: string) => api<ResourceNote>(`/admin/resources/${id}/upload/complete`, { method: "POST" }),
  upload: async (id: string, file: File) => {
    const mime_type = validateResourceFile(file);
    const signed = await api<{ url: string; headers: Record<string, string> }>(`/admin/resources/${id}/upload`, {
      method: "POST", ...json({ filename: file.name, mime_type, size_bytes: file.size }),
    });
    const response = await fetch(signed.url, { method: "PUT", headers: signed.headers, body: file });
    if (!response.ok) throw new Error("The upload failed. Please try again.");
    const result = await resourcesApi.verify(id);
    if (result.attachment_status !== "clean") throw new Error("The file did not pass scanning and remains hidden.");
    return result;
  },
  download: async (audience: "client" | "worker" | "admin", id: string) => {
    const result = await api<{ url: string }>(`/${audience}/resources/${id}/file`);
    window.location.assign(result.url.startsWith("/") ? `${API_URL}${result.url}` : result.url);
  },
};
