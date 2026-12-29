import { intakeReferral } from "@/lib/intake-referral";
/**
 * Public API client (no sign-in): local sign-in and password recovery. Mirrors backend/app/api/v1/public.py.
 */

import { api } from "@/lib/api/client";
import type { SessionInfo } from "@/lib/auth/session";

const json = (body: unknown): RequestInit => ({ body: JSON.stringify(body) });

export type RegisterInput = {
  email: string;
  password: string;
  full_name: string;
  /** Compulsory greeting handle, e.g. Kibiru → "Good morning Kibiru". */
  username: string;
  /** An expert is a worker. The account stays pending until an admin approves it and picks the working role. */
  role?: "client" | "expert";
  /** From registerVerify: proves the email passed code verification (valid 30 minutes). */
  email_proof: string;
};

export type RegisterResult = {
  ok: boolean;
  status: string;
  username: string;
  message: string;
};

/** `no_account` carries what sign-up needs; without a proof the email still needs its code. */
export type GoogleResult = { status: "signed_in" | "code_required" | "no_account"; session: SessionInfo | null; email: string | null; full_name: string | null; email_proof: string | null };

export const publicApi = {
  signInOptions: () => api<{ google: boolean }>("/public/sign-in-options"),
  googleStart: () => api<{ url: string }>("/public/google/start", { method: "POST" }),
  googleFinish: (code: string, state: string) => api<GoogleResult>("/public/google/finish", { method: "POST", ...json({ code, state }) }),
  /** The emailed code. Without one, a fresh code is sent. */
  googleCode: (code?: string) => api<GoogleResult>("/public/google/code", { method: "POST", ...json({ code }) }),
  /** Email and password; the backend sets the httpOnly session cookie. */
  login: (email: string, password: string, code?: string) =>
    api<SessionInfo>("/public/login", {
      method: "POST",
      ...json({ email, password, code }),
    }),
  /** Sign-up step 1: email a 6-digit verification code. */
  registerStart: (email: string) =>
    api<{ ok: boolean; resends_remaining: number }>("/public/register/start", {
      method: "POST",
      ...json({ email }),
    }),
  /** Sign-up step 2: confirm the code; returns the proof the final register call needs. */
  registerVerify: (email: string, code: string) =>
    api<{ email_proof: string }>("/public/register/verify", { method: "POST", ...json({ email, code }) }),
  /** Sign-up step 3: rejects with 409 when the username is taken (capitals are ignored). */
  registerUsername: (email: string, username: string, email_proof: string) =>
    api<{ ok: boolean }>("/public/register/username", { method: "POST", ...json({ email, username, email_proof }) }),
  /** Final sign-up step — pending until admin approval (no session cookie). */
  register: (body: RegisterInput) =>
    api<RegisterResult>("/public/register", {
      method: "POST",
      ...json({ role: "client", ...body, intake_token: intakeReferral() }),
    }),
  logout: () => api<{ ok: boolean }>("/public/logout", { method: "POST" }),
  /** The signed-in account; rejects with a 401 ApiError when there is no session. */
  session: () => api<SessionInfo>("/public/session"),
  passwordRecovery: (email: string) =>
    api<{ ok: boolean }>("/public/password-recovery", { method: "POST", ...json({ email }) }),
  passwordReset: (token: string, new_password: string, invite?: string) =>
    api<{ ok: boolean; detail?: string }>("/public/password-reset", {
      method: "POST",
      ...json(invite ? { invite, new_password } : { token, new_password }),
    }),
  changePassword: (current_password: string, new_password: string) =>
    api<{ ok: boolean }>("/public/change-password", {
      method: "POST",
      ...json({ current_password, new_password }),
    }),
};
