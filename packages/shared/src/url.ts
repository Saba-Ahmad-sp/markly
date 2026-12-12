import { canonicalYouTubeUrl, parseYouTube, type YouTubeRef } from "./youtube";

export type Platform = "youtube" | "instagram" | "tiktok" | "x" | "vimeo" | "reddit" | "web";

export interface NormalizedLink {
  /** The URL as the user gave it (trimmed, with a scheme). */
  url: string;
  /** Stable form used for duplicate detection and display. */
  normalizedUrl: string;
  platform: Platform;
  youtube: YouTubeRef | null;
  /** Unique per user: `yt:<id>` for YouTube, else the normalized URL. */
  dedupeKey: string;
}

const TRACKING_PARAMS = new Set([
  "fbclid",
  "gclid",
  "dclid",
  "msclkid",
  "yclid",
  "twclid",
  "ttclid",
  "igsh",
  "igshid",
  "si",
  "feature",
  "ref",
  "ref_src",
  "ref_url",
  "mc_cid",
  "mc_eid",
  "_hsenc",
  "_hsmi",
  "mkt_tok",
  "spm",
]);
const X_EXTRA_PARAMS = new Set(["s", "t"]);
const MOBILE_HOSTS: Record<string, string> = {
  "m.youtube.com": "youtube.com",
  "mobile.twitter.com": "x.com",
  "mobile.x.com": "x.com",
  "twitter.com": "x.com",
  "m.facebook.com": "facebook.com",
  "old.reddit.com": "reddit.com",
  "m.reddit.com": "reddit.com",
  "vm.tiktok.com": "vm.tiktok.com",
};

/** Adds https:// to bare domains like "youtu.be/abc". Returns null for non-web input. */
export function toUrl(raw: string): URL | null {
  const value = raw.trim();
  if (!value) return null;
  const withScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(value)
    ? value
    : /^[\w-]+(\.[\w-]+)+(\/|$|\?)/.test(value)
      ? `https://${value}`
      : null;
  if (!withScheme) return null;
  try {
    const url = new URL(withScheme);
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    if (!url.hostname.includes(".")) return null;
    return url;
  } catch {
    return null;
  }
}

export function detectPlatform(host: string): Platform {
  const h = host.toLowerCase().replace(/^www\./, "");
  if (h === "youtu.be" || h.endsWith("youtube.com") || h.endsWith("youtube-nocookie.com")) return "youtube";
  if (h === "instagram.com" || h.endsWith(".instagram.com")) return "instagram";
  if (h === "tiktok.com" || h.endsWith(".tiktok.com")) return "tiktok";
  if (h === "x.com" || h === "twitter.com" || h.endsWith(".twitter.com")) return "x";
  if (h === "vimeo.com" || h.endsWith(".vimeo.com")) return "vimeo";
  if (h === "reddit.com" || h.endsWith(".reddit.com") || h === "redd.it") return "reddit";
  return "web";
}

/** Cleans a URL for storage and duplicate detection. Returns null if it isn't a web link. */
export function normalizeLink(raw: string): NormalizedLink | null {
  const url = toUrl(raw);
  if (!url) return null;

  const youtube = parseYouTube(url);
  if (youtube) {
    const normalizedUrl = canonicalYouTubeUrl(youtube);
    return {
      url: url.toString(),
      normalizedUrl,
      platform: "youtube",
      youtube,
      dedupeKey: `yt:${youtube.videoId}`,
    };
  }

  const clean = new URL(url.toString());
  let host = clean.hostname.toLowerCase().replace(/^www\./, "");
  host = MOBILE_HOSTS[host] ?? host;
  clean.hostname = host;
  clean.hash = "";
  clean.port = "";
  const platform = detectPlatform(host);

  const kept = [...clean.searchParams.entries()]
    .filter(([key]) => {
      const k = key.toLowerCase();
      if (k.startsWith("utm_")) return false;
      if (TRACKING_PARAMS.has(k) && !(k === "ref" && host === "github.com")) return false;
      if (platform === "x" && X_EXTRA_PARAMS.has(k)) return false;
      if (platform === "instagram") return false;
      return true;
    })
    .sort(([a], [b]) => a.localeCompare(b));
  clean.search = "";
  for (const [k, v] of kept) clean.searchParams.append(k, v);

  if (clean.pathname.length > 1 && clean.pathname.endsWith("/")) {
    clean.pathname = clean.pathname.replace(/\/+$/, "");
  }
  clean.protocol = "https:";
  const normalizedUrl = clean.toString();
  return {
    url: url.toString(),
    normalizedUrl,
    platform,
    youtube: null,
    dedupeKey: normalizedUrl,
  };
}

const URL_RE =
  /\bhttps?:\/\/[^\s<>"'`]+|\b(?:www\.|youtu\.be\/|(?:m\.)?youtube\.com\/|instagram\.com\/|tiktok\.com\/|x\.com\/|vimeo\.com\/)[^\s<>"'`]+/gi;
const HREF_RE = /href\s*=\s*["']([^"']+)["']/gi;

function trimTrailing(candidate: string): string {
  let value = candidate.replace(/[.,;:!?'"*]+$/, "");
  // Drop an unmatched closing bracket, e.g. "(see https://a.com/x)".
  for (const [open, close] of [
    ["(", ")"],
    ["[", "]"],
  ] as const) {
    while (value.endsWith(close) && value.split(open).length < value.split(close).length) {
      value = value.slice(0, -1);
    }
  }
  return value;
}

/** Finds every web link in pasted text and/or HTML, in order, without duplicates. */
export function extractLinks(input: {
  text?: string | null;
  html?: string | null;
  uriList?: string | null;
}): NormalizedLink[] {
  const candidates: string[] = [];
  if (input.uriList) {
    for (const line of input.uriList.split(/\r?\n/)) {
      if (line && !line.startsWith("#")) candidates.push(line.trim());
    }
  }
  if (input.html) {
    for (const m of input.html.matchAll(HREF_RE)) if (m[1]) candidates.push(m[1]);
  }
  if (input.text) {
    for (const m of input.text.matchAll(URL_RE)) candidates.push(trimTrailing(m[0]));
  }
  const seen = new Set<string>();
  const out: NormalizedLink[] = [];
  for (const c of candidates) {
    const link = normalizeLink(c.replace(/&amp;/g, "&"));
    if (!link || seen.has(link.dedupeKey)) continue;
    seen.add(link.dedupeKey);
    out.push(link);
  }
  return out;
}
