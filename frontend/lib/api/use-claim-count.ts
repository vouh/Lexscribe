"use client";

import { useEffect, useState } from "react";
import { adminApi } from "./admin";

const POLL_MS = 15_000;
const CHANGED = "admin:claims-updated";

/** Tell the side panel and tabs that a claim was just answered. */
export const notifyClaimsChanged = () => window.dispatchEvent(new Event(CHANGED));

/** Workers waiting for an answer on an open task, kept up to date while the page is visible. */
export function useClaimCount(enabled = true): number {
  const [count, setCount] = useState(0);
  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    const load = () => {
      if (document.visibilityState !== "visible") return;
      // A failed check keeps the last number; the next one corrects it.
      adminApi.claimCount().then((row) => { if (!cancelled) setCount(row.count); }, () => {});
    };
    load();
    const id = setInterval(load, POLL_MS);
    window.addEventListener(CHANGED, load);
    document.addEventListener("visibilitychange", load);
    return () => {
      cancelled = true;
      clearInterval(id);
      window.removeEventListener(CHANGED, load);
      document.removeEventListener("visibilitychange", load);
    };
  }, [enabled]);
  return enabled ? count : 0;
}
