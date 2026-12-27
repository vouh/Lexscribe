"use client";

import type { ReactNode } from "react";
import { RoleGate } from "./role-gate";

/**
 * Client area gate: client accounts only; everyone else is sent to their own dashboard or to /login.
 */
export function ClientAuthGate({ children }: { children: ReactNode }) {
  return <RoleGate area="client">{children}</RoleGate>;
}
