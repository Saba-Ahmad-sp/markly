/** 754 -> "12:34", 3725 -> "1:02:05" */
export function formatDuration(totalSeconds: number | null | undefined): string {
  if (totalSeconds == null || totalSeconds < 0) return "";
  const s = Math.floor(totalSeconds % 60);
  const m = Math.floor((totalSeconds / 60) % 60);
  const h = Math.floor(totalSeconds / 3600);
  const ss = String(s).padStart(2, "0");
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${ss}` : `${m}:${ss}`;
}

/** ISO 8601 duration from the YouTube Data API ("PT1H2M3S") -> seconds */
export function parseIsoDuration(iso: string | null | undefined): number | null {
  if (!iso) return null;
  const m = /^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/.exec(iso);
  if (!m) return null;
  const [, d, h, mi, s] = m;
  return Number(d ?? 0) * 86400 + Number(h ?? 0) * 3600 + Number(mi ?? 0) * 60 + Number(s ?? 0);
}

/** "just now", "5 min", "3 h", "2 days", "3 weeks", "Mar 2025" */
export function relativeTime(iso: string, now: Date = new Date()): string {
  const then = new Date(iso);
  const diff = Math.max(0, now.getTime() - then.getTime()) / 1000;
  if (diff < 60) return "just now";
  if (diff < 3600) return `${Math.floor(diff / 60)} min`;
  if (diff < 86400) return `${Math.floor(diff / 3600)} h`;
  const days = Math.floor(diff / 86400);
  if (days === 1) return "1 day";
  if (days < 7) return `${days} days`;
  if (days < 35) {
    const w = Math.floor(days / 7);
    return w === 1 ? "1 week" : `${w} weeks`;
  }
  return then.toLocaleDateString("en", { month: "short", year: "numeric" });
}

/** Longer phrase for toasts: "saved 3 days ago" */
export function savedAgo(iso: string, now: Date = new Date()): string {
  const r = relativeTime(iso, now);
  if (r === "just now") return "saved just now";
  if (/^[A-Z]/.test(r)) return `saved in ${r}`;
  return `saved ${r.replace(/^(\d+) min$/, "$1 min")} ago`;
}
