/**
 * Typed client for the FastAPI Central Platform Core.
 * Owner: shared (Dev 1 leads). Changes here need cross-review from both developers.
 * TODO: generate types from the backend OpenAPI schema (e.g. openapi-typescript) once endpoints exist.
 */

import { monthHeaders } from "@/lib/site-month-state";

export const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8001";

/** Point local demo `/dev/media/…` links at the same API host the app uses (avoids stale :8000 defaults). */
export function resolveMediaUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  if (API_URL.startsWith("/") && url.startsWith("/dev/media/")) return `${API_URL}${url}`;
  try {
    const api = new URL(API_URL);
    const resolved = new URL(url, api.origin);
    if (resolved.pathname.startsWith("/dev/media/")) {
      return `${api.origin}${resolved.pathname}${resolved.search}`;
    }
    return resolved.href;
  } catch {
    return url;
  }
}

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

export async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const method = (init?.method ?? "GET").toUpperCase();
  const hasBody = init?.body !== undefined && init?.body !== null;
  // Avoid Content-Type on bodyless DELETE/GET — some stacks answer those with 405.
  const headers = new Headers(init?.headers);
  for (const [key, value] of Object.entries(monthHeaders(path))) headers.set(key, value);
  if (hasBody && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }
  const res = await fetch(`${API_URL}/api/v1${path}`, {
    ...init,
    method,
    headers,
    credentials: "include",
  });
  if (!res.ok) throw new ApiError(res.status, await res.text());
  if (res.status === 204) return undefined as T;
  const text = await res.text();
  if (!text) return undefined as T;
  return JSON.parse(text) as T;
}
