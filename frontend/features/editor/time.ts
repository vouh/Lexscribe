/** hh:mm:ss for media positions given in milliseconds. */
export function formatMs(ms: number) {
  const total = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  return [h, m, s].map((n) => String(n).padStart(2, "0")).join(":");
}

/** Parse `hh:mm:ss`, `mm:ss`, or plain seconds into milliseconds. Returns null if invalid. */
export function parseMs(value: string): number | null {
  const raw = value.trim();
  if (!raw) return null;
  if (/^\d+$/.test(raw)) return Math.max(0, Number(raw) * 1000);
  const parts = raw.split(":").map((p) => p.trim());
  if (parts.length < 2 || parts.length > 3 || parts.some((p) => p === "" || !/^\d+$/.test(p))) return null;
  const nums = parts.map(Number);
  const [h, m, s] = parts.length === 3 ? nums : [0, nums[0], nums[1]];
  if (m >= 60 || s >= 60) return null;
  return Math.max(0, ((h ?? 0) * 3600 + (m ?? 0) * 60 + (s ?? 0)) * 1000);
}
