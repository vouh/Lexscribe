/** Staff roles and permissions. Mirrors backend/app/api/v1/access.py. */

import { api } from "./client";

export type Permission = { id: string; category: string; label: string };
export type AccessRole = {
  id: string; name: string; is_read_only: boolean;
  /** Set on one person's own version of another role. */
  base_role_id: string | null;
  permission_ids: string[];
  members: { id: string; name: string; email: string }[];
};
export type StaffAccess = {
  id: string; name: string; email: string; account: string; super_admin: boolean;
  role_id: string | null; roles: string[]; customised: boolean; permission_ids: string[];
};

const json = (method: string, body: unknown): RequestInit => ({ method, body: JSON.stringify(body) });

export const accessApi = {
  permissions: () => api<Permission[]>("/admin/access/permissions"),
  roles: () => api<AccessRole[]>("/admin/access/roles"),
  staff: () => api<StaffAccess[]>("/admin/access/staff"),
  createRole: (name: string, permission_ids: string[]) => api<AccessRole>("/admin/access/roles", json("POST", { name, permission_ids })),
  updateRole: (id: string, body: { name?: string; permission_ids?: string[]; member_ids?: string[] }) => api<AccessRole>(`/admin/access/roles/${id}`, json("PATCH", body)),
  deleteRole: (id: string) => api(`/admin/access/roles/${id}`, { method: "DELETE" }),
  assign: (userId: string, body: { role_id?: string; permission_ids?: string[]; super_admin?: boolean }) =>
    api<StaffAccess>(`/admin/access/staff/${userId}`, json("PUT", body)),
};
