export type YouTubeKind = "video" | "short" | "live";

export interface YouTubeRef {
  videoId: string;
  kind: YouTubeKind;
  /** Start position from `t=` / `start=`, in whole seconds. */
  startSeconds: number | null;
}

const ID_RE = /^[A-Za-z0-9_-]{11}$/;
const YT_HOSTS = new Set([
  "youtube.com",
  "www.youtube.com",
  "m.youtube.com",
  "music.youtube.com",
  "youtube-nocookie.com",
  "www.youtube-nocookie.com",
]);

/** Parses "90", "90s", "1m30s", "1h2m3s" into seconds. */
export function parseTimestamp(raw: string | null | undefined): number | null {
  if (!raw) return null;
  const value = raw.trim().toLowerCase();
  if (/^\d+$/.test(value)) return Number(value) || null;
  const match = /^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?$/.exec(value);
  if (!match || value === "") return null;
  const [, h, m, s] = match;
  const total = Number(h ?? 0) * 3600 + Number(m ?? 0) * 60 + Number(s ?? 0);
  return total > 0 ? total : null;
}

/** Returns the YouTube video a URL points at, or null if it isn't a single video. */
export function parseYouTube(input: URL | string): YouTubeRef | null {
  let url: URL;
  try {
    url = typeof input === "string" ? new URL(input) : input;
  } catch {
    return null;
  }
  const host = url.hostname.toLowerCase();
  const start = parseTimestamp(url.searchParams.get("t") ?? url.searchParams.get("start"));
  const segments = url.pathname.split("/").filter(Boolean);

  if (host === "youtu.be" || host === "www.youtu.be") {
    const id = segments[0];
    return id && ID_RE.test(id) ? { videoId: id, kind: "video", startSeconds: start } : null;
  }
  if (!YT_HOSTS.has(host)) return null;

  const [first, second] = segments;
  if (first === "watch") {
    const id = url.searchParams.get("v");
    return id && ID_RE.test(id) ? { videoId: id, kind: "video", startSeconds: start } : null;
  }
  if (second && ID_RE.test(second)) {
    if (first === "shorts") return { videoId: second, kind: "short", startSeconds: start };
    if (first === "live") return { videoId: second, kind: "live", startSeconds: start };
    if (first === "embed" || first === "v" || first === "e")
      return { videoId: second, kind: "video", startSeconds: start };
  }
  return null;
}

export function canonicalYouTubeUrl(ref: YouTubeRef): string {
  return ref.kind === "short"
    ? `https://www.youtube.com/shorts/${ref.videoId}`
    : `https://www.youtube.com/watch?v=${ref.videoId}`;
}

export function youTubeThumbUrl(videoId: string, variant: "maxresdefault" | "hqdefault" | "oar2"): string {
  return `https://i.ytimg.com/vi/${videoId}/${variant}.jpg`;
}

export function youTubeEmbedUrl(videoId: string, startSeconds?: number | null): string {
  const params = new URLSearchParams({
    autoplay: "1",
    rel: "0",
    modestbranding: "1",
    playsinline: "1",
  });
  if (startSeconds) params.set("start", String(startSeconds));
  return `https://www.youtube-nocookie.com/embed/${videoId}?${params}`;
}
