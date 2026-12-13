/**
 * Client session helpers (charter: frontend/lib/ auth).
 * Demo storage until Cognito/Auth0 is wired in proxy.ts.
 */

export type AppRole = "admin" | "client" | "worker";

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
}

export function displayNameFromEmail(email: string, fallback = "User"): string {
  return email.split("@")[0] || fallback;
}
