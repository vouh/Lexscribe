"use client";

import { useSyncExternalStore } from "react";

import { calendarMonth, SITE_MONTH_EVENT as EVENT, storedSiteMonth } from "./site-month-state";
export { applySiteMonth, calendarMonth, monthLabel } from "./site-month-state";

const subscribe = (callback: () => void) => {
  window.addEventListener(EVENT, callback);
  window.addEventListener("storage", callback);
  const timer = window.setInterval(callback, 30_000);
  return () => { window.removeEventListener(EVENT, callback); window.removeEventListener("storage", callback); window.clearInterval(timer); };
};
const getSnapshot = () => `${storedSiteMonth()}|${calendarMonth()}`;

export function useSiteMonth() {
  const stored = useSyncExternalStore(subscribe, getSnapshot, () => "");
  const [selected, current] = stored.split("|");
  const month = /^20\d{2}-(0[1-9]|1[0-2])$/.test(selected) && selected <= current ? selected : current;
  return { month: month || "", historical: !!month && month !== current, ready: !!stored };
}

