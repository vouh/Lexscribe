"use client";

import { useEffect, useRef } from "react";

/** Refreshes server-owned client data while the page is visible and on browser focus. */
export function useClientRefresh(refresh: () => Promise<unknown>, intervalMs = 30_000) {
  const refreshRef = useRef(refresh);
  const runningRef = useRef(false);

  useEffect(() => { refreshRef.current = refresh; }, [refresh]);

  useEffect(() => {
    async function run() {
      if (document.visibilityState !== "visible" || runningRef.current) return;
      runningRef.current = true;
      try { await refreshRef.current(); }
      finally { runningRef.current = false; }
    }

    const timer = window.setInterval(() => { void run(); }, intervalMs);
    window.addEventListener("focus", run);
    document.addEventListener("visibilitychange", run);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", run);
      document.removeEventListener("visibilitychange", run);
    };
  }, [intervalMs]);
}
