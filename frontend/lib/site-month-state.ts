/** Browser-local selection; importing the API client on the server is safe. */
export const SITE_MONTH_KEY = "lexscribe.site-month";
export const SITE_MONTH_EVENT = "lexscribe:site-month";
export const calendarMonth = (date = new Date()) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
export function storedSiteMonth() {
  try { return typeof window === "undefined" ? "" : window.localStorage.getItem(SITE_MONTH_KEY) ?? ""; }
  catch { return ""; }
}

export function applySiteMonth(month: string) {
  if (!/^20\d{2}-(0[1-9]|1[0-2])$/.test(month) || month > calendarMonth()) throw new Error("Choose the current month or an earlier month.");
  if (month === calendarMonth()) window.localStorage.removeItem(SITE_MONTH_KEY);
  else window.localStorage.setItem(SITE_MONTH_KEY, month);
  window.dispatchEvent(new Event(SITE_MONTH_EVENT));
}

export function monthHeaders(path: string): Record<string, string> {
  if (typeof window === "undefined" || path.startsWith("/public/") || path.includes("/finance/calendar") || path.startsWith("/admin/working-months")) return {};
  const selected = storedSiteMonth();
  const month = /^20\d{2}-(0[1-9]|1[0-2])$/.test(selected) && selected <= calendarMonth() ? selected : calendarMonth();
  return { "X-Working-Month": month, "X-Working-Timezone": Intl.DateTimeFormat().resolvedOptions().timeZone };
}

export const monthLabel = (month: string) => month ? new Date(`${month}-01T12:00:00Z`).toLocaleDateString("en-US", { month: "long", year: "numeric", timeZone: "UTC" }) : "Current month";
