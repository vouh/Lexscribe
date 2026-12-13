"use client";

import type { ReactNode } from "react";
import { RoleGate } from "./role-gate";

/**
 * Admin area gate: super admins and admins only. Signed-out visitors go to /login; other roles are sent
 * to their own dashboard. The backend enforces the same rule on every /admin API call.
 */
export function AdminAuthGate({ children }: { children: ReactNode }) {
  return <RoleGate area="admin">{children}</RoleGate>;
}
