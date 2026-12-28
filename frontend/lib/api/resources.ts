import { api } from "./client";

export type ResourceNote = {
  id: string; title: string; body: string; category: string; audience: "client" | "worker";
  link_url: string | null; sort_order: number; is_published: boolean;
  attachment_name: string | null; attachment_mime: string | null;
  attachment_size: number | null; attachment_status: string | null;
};
export type ResourceInput = Pick<ResourceNote, "title" | "body" | "category" | "audience" | "link_url" | "sort_order" | "is_published">;
const json = (body: unknown) => ({ body: JSON.stringify(body) });
const types: Record<string, string> = {
  pdf: "application/pdf", docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", webp: "image/webp",
};
export function validateResourceFile(file: File) {
  const mime = types[file.name.split(".").pop()?.toLowerCase() ?? ""];
  if (!mime) throw new Error("Choose a PDF, DOCX, PNG, JPEG or WebP file.");
  if (!file.size || file.size > 10_000_000) throw new Error("Choose a file smaller than 10 MB.");
  return mime;
}
export const resourcesApi = {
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
    window.location.assign(result.url);
  },
};
