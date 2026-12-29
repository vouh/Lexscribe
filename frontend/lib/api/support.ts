import { api } from "./client";

export type SupportAudience = "client" | "worker";
type SupportView = { admin?: boolean; audience?: SupportAudience };
export type SupportThread = {
  id: string; name: string; role: string; user_id?: string; email?: string;
  audience: SupportAudience | "legacy";
  last_message: string | null; last_message_at: string | null; unread: number;
};
export type SupportMessage = { id: string; body: string; created_at: string; from_support: boolean };
export type Conversation = { thread: SupportThread; messages: SupportMessage[]; has_more: boolean };
export type NotificationSettings = { emails: string[]; email_configured: boolean; pending_emails: number };

function conversationPath(id: string, action = "", view: SupportView = {}, before?: string) {
  const query = new URLSearchParams();
  if (!view.admin && view.audience) query.set("audience", view.audience);
  if (before) query.set("before", before);
  return `${view.admin ? "/admin/support" : "/support/threads"}/${id}${action}${query.size ? `?${query}` : ""}`;
}

export const supportApi = {
  own: (audience: SupportAudience) => api<SupportThread | null>(`/support/threads?audience=${audience}`),
  open: (userId?: string, audience?: SupportAudience) => api<SupportThread>("/support/threads", {
    method: "POST", body: JSON.stringify({ user_id: userId, audience }),
  }),
  inbox: (query = "", page = 0) => api<{ items: SupportThread[]; has_more: boolean }>(
    `/admin/support?q=${encodeURIComponent(query)}&offset=${page * 100}`),
  conversation: (id: string, before?: string, view?: SupportView) => api<Conversation>(conversationPath(id, "", view, before)),
  send: (id: string, body: string, requestId: string, view?: SupportView) => api<SupportMessage>(conversationPath(id, "/messages", view), {
    method: "POST", body: JSON.stringify({ body, request_id: requestId }),
  }),
  read: (id: string, messageId: string, view?: SupportView) => api(conversationPath(id, "/read", view), {
    method: "POST", body: JSON.stringify({ message_id: messageId }),
  }),
  deleteMessages: (id: string, ids: string[], view?: SupportView) => api(conversationPath(id, "/messages/delete", view), {
    method: "POST", body: JSON.stringify({ ids }),
  }),
  clear: (id: string, view?: SupportView) => view?.admin
    ? supportApi.clearConversations([id])
    : api(conversationPath(id, "/clear", view), { method: "POST" }),
  clearConversations: (ids: string[]) => api("/admin/support/clear", { method: "POST", body: JSON.stringify({ ids }) }),
  settings: () => api<NotificationSettings>("/admin/notification-settings"),
  saveSettings: (emails: string[]) => api<NotificationSettings>("/admin/notification-settings", {
    method: "PUT", body: JSON.stringify({ emails }),
  }),
};
