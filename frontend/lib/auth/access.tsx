"use client";

import { createContext, useContext, type ReactNode } from "react";
import type { SessionInfo } from "@/lib/auth/session";

const SessionContext = createContext<SessionInfo | null>(null);

/** Filled by the dashboard gate, so pages know who is signed in without asking again. */
export const SessionProvider = SessionContext.Provider;
export const useSession = () => useContext(SessionContext);

/** The Roles page. It isn't given by a permission: super admins manage it and Read Only staff can look. */
export const ROLES_PAGE = "roles";
/** Any of these shows what clients pay. */
export const PRICES = ["finance.view", "orders.quote"];

export function allows(session: SessionInfo | null, needs?: readonly string[]): boolean {
  if (!needs?.length) return true;
  if (!session) return false;
  return session.super_admin || needs.some((need) => need === ROLES_PAGE ? !!session.read_only : session.permissions.includes(need));
}

/** `can("tasks.edit")`: whether to show a control. The server checks every request again. */
export function useCan() {
  const session = useSession();
  return (...needs: string[]) => allows(session, needs);
}

/** Shows its children to staff whose role grants at least one of `need`. */
export function Can({ need, children }: { need: string | string[]; children: ReactNode }) {
  return useCan()(...(typeof need === "string" ? [need] : need)) ? children : null;
}
