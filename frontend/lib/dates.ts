/** Plain dates (YYYY-MM-DD) belong to no time zone, so they are read and shown in UTC. */
const show = (date: string, options: Intl.DateTimeFormatOptions) => new Date(`${date}T00:00:00Z`).toLocaleDateString("en-US", { ...options, timeZone: "UTC" });
export const shortDay = (date: string) => show(date, { month: "short", day: "numeric" });
export const fullDay = (date: string) => show(date, { month: "short", day: "numeric", year: "numeric" });
export const addDays = (date: string, days: number) => new Date(Date.parse(`${date}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
export const daysBetween = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000) + 1;
