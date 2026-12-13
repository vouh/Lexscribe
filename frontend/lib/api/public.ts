/**
 * Public API client (no sign-in): local sign-in and password recovery. Mirrors backend/app/api/v1/public.py.
 */

import { api } from "@/lib/api/client";

const json = (body: unknown): RequestInit => ({ body: JSON.stringify(body) });

export const publicApi = {
  /** Development sign-in; the backend sets the httpOnly session cookie. */
  login: (email: string, password: string) =>
    api<{ ok: boolean; full_name: string; role: string }>("/public/login", {
      method: "POST",
      ...json({ email, password }),
    }),
  logout: () => api<{ ok: boolean }>("/public/logout", { method: "POST" }),
  passwordRecovery: (email: string) =>
    api<{ ok: boolean }>("/public/password-recovery", { method: "POST", ...json({ email }) }),
  passwordReset: (token: string, new_password: string) =>
    api<{ ok: boolean; detail?: string }>("/public/password-reset", {
      method: "POST",
      ...json({ token, new_password }),
    }),
};
