"use client";

import type { ReactNode } from "react";
import { RoleGate } from "@/components/auth/role-gate";

/**
 * Worker area gate (transcriber, proofreader, certifier). Signed-out visitors go to /login; other roles
 * are sent to their own dashboard. The backend enforces role, MFA and assignment scope on every request.
 */
export function WorkerShell({ children }: { children: ReactNode }) {
  return <RoleGate area="worker">{children}</RoleGate>;
}
