const key = "lexscribe-intake-referral";
export function intakeReferral() {
  if (typeof window === "undefined") return undefined;
  try {
    const token = new URLSearchParams(window.location.search).get("intake");
    if (token && /^[A-Za-z0-9_-]{30,100}$/.test(token)) sessionStorage.setItem(key, token);
    return sessionStorage.getItem(key) ?? undefined;
  } catch { return undefined; }
}
