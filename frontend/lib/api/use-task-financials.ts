"use client";

import { useEffect, useRef } from "react";
import { adminApi, type AdminTask } from "./admin";
import { subscribeFinancialChanges } from "./financial-changes";

/** Refresh amounts independently so playing audio and transcript state stay intact. */
export function useTaskFinancials(taskId: string, orderId: string | undefined, update: (task: AdminTask) => void) {
  const updateRef = useRef(update);
  useEffect(() => { updateRef.current = update; });
  useEffect(() => {
    if (!orderId) return;
    let stopped = false;
    let busy = false;
    let pending = false;
    async function refresh() {
      if (stopped || document.visibilityState !== "visible") return;
      if (busy) { pending = true; return; }
      busy = true;
      try {
        const task = await adminApi.taskSummary(taskId);
        if (!stopped) updateRef.current(task);
      } catch { /* Keep the last saved amounts and retry on the next update. */ }
      finally {
        busy = false;
        if (pending && !stopped) { pending = false; void refresh(); }
      }
    }
    const unsubscribe = subscribeFinancialChanges((change) => {
      if (change.taskId === taskId || change.orderId === orderId) void refresh();
    });
    const onFocus = () => { void refresh(); };
    const timer = window.setInterval(onFocus, 5000);
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onFocus);
    return () => {
      stopped = true;
      window.clearInterval(timer);
      unsubscribe();
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onFocus);
    };
  }, [taskId, orderId]);
}
