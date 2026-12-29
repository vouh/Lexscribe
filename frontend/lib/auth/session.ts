/**
 * Client session helpers (charter: frontend/lib/ auth).
 * Demo storage until Cognito/Auth0 is wired in proxy.ts.
 */

export type AppRole = "admin" | "client" | "worker";

/** Account roles from the backend (backend/app/models/enums.py UserRole). */
export type UserRole = "super_admin" | "admin" | "transcriber" | "proofreader" | "certifier" | "client";

/** GET /api/v1/public/session — who is signed in and the dashboard their role lands on. */
export type SessionInfo = {
  email: string;
  full_name: string;
  /** Compulsory handle shown in greetings ("Good morning Kibiru"). */
  username: string;
  role: UserRole;
  home: string;
  permissions: string[];
  super_admin: boolean;
  /** Staff with the Read Only role: every page, no changes. */
  read_only?: boolean;
  /** After admin invite — must visit /change-password before using the app. */
  must_change_password?: boolean;
};

/** Which dashboard area a role belongs to. */
export function areaForRole(role: UserRole): AppRole {
  if (role === "super_admin" || role === "admin") return "admin";
  if (role === "client") return "client";
  return "worker";
}

/** Whether this account may open a dashboard area. Super admins can open every area. */
export function canAccessArea(session: Pick<SessionInfo, "role" | "super_admin"> & Partial<Pick<SessionInfo, "permissions">>, area: AppRole): boolean {
  return session.super_admin || areaForRole(session.role) === area
    || (area === "worker" && session.role === "admin" && !!session.permissions?.includes("worker:self"));
}

/** Sign-out lands on the sign-in page; `signedout` stops it bouncing back while the logout call finishes. */
export const SIGNED_OUT_URL = "/login?signedout=1";

/** A `next` path is only honoured when it stays on this site. */
export function safeNext(next: string | null): string | null {
  return next && next.startsWith("/") && !next.startsWith("//") ? next : null;
}

const SESSION_KEYS: Record<AppRole, string> = {
  admin: "lexscribe-admin-session",
  client: "lexscribe-client-session",
  worker: "lexscribe-worker-session",
};

function storage(): Storage | null {
  try {
    return typeof window !== "undefined" ? window.sessionStorage : null;
  } catch {
    return null;
  }
}

export function getSessionEmail(role: AppRole): string | null {
  return storage()?.getItem(SESSION_KEYS[role]) ?? null;
}

export function setSessionEmail(role: AppRole, email: string): void {
  storage()?.setItem(SESSION_KEYS[role], email);
}

export function clearSession(role: AppRole): void {
  storage()?.removeItem(SESSION_KEYS[role]);
  if (typeof window !== "undefined") window.localStorage.removeItem("lexscribe.site-month");
  // End the server session too (httpOnly cookie). Fire-and-forget: navigation continues either way.
  const base = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000";
  void fetch(`${base}/api/v1/public/logout`, { method: "POST", credentials: "include", keepalive: true }).catch(() => {});
}

export function displayNameFromEmail(email: string, fallback = "User"): string {
  return email.split("@")[0] || fallback;
}
