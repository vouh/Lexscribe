export type FinancialChange = { orderId?: string; taskId?: string };
const EVENT = "lexscribe:financial-change";

/** Broadcast successful saves, using IDs only, to this page and other tabs. */
export function notifyFinancialChange(change: FinancialChange) {
  if (typeof window === "undefined") return;
  const value = { ...change, nonce: `${Date.now()}-${Math.random()}` };
  window.dispatchEvent(new CustomEvent(EVENT, { detail: value }));
  try { window.localStorage.setItem(EVENT, JSON.stringify(value)); } catch { /* Same-tab updates still work when storage is blocked. */ }
}

export function subscribeFinancialChanges(listener: (change: FinancialChange) => void) {
  const deliver = (value: unknown) => {
    if (!value || typeof value !== "object") return;
    const change = value as FinancialChange;
    if (typeof change.orderId === "string" || typeof change.taskId === "string") listener(change);
  };
  const local = (event: Event) => deliver((event as CustomEvent).detail);
  const remote = (event: StorageEvent) => {
    if (event.key !== EVENT || !event.newValue) return;
    try { deliver(JSON.parse(event.newValue)); } catch { /* Ignore invalid messages. */ }
  };
  window.addEventListener(EVENT, local);
  window.addEventListener("storage", remote);
  return () => {
    window.removeEventListener(EVENT, local);
    window.removeEventListener("storage", remote);
  };
}
