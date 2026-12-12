import "server-only";
import type { NormalizedLink } from "@markly/shared";
import { parsePageMeta } from "../html-meta";
import { safeFetch, safeFetchJson } from "../safe-fetch";
import { emptyMeta, type ResolvedMeta } from "./types";

interface OEmbed {
  title?: string;
  author_name?: string;
  provider_name?: string;
  thumbnail_url?: string;
  duration?: number;
}

const OEMBED: Partial<Record<NormalizedLink["platform"], (url: string) => string>> = {
  vimeo: (u) => `https://vimeo.com/api/oembed.json?url=${encodeURIComponent(u)}`,
  tiktok: (u) => `https://www.tiktok.com/oembed?url=${encodeURIComponent(u)}`,
};

async function viaOEmbed(link: NormalizedLink): Promise<ResolvedMeta | null> {
  const endpoint = OEMBED[link.platform];
  if (!endpoint) return null;
  const data = await safeFetchJson<OEmbed>(endpoint(link.normalizedUrl));
  const meta = emptyMeta(link.platform === "tiktok" ? "short" : "video");
  meta.title = data.title ?? null;
  meta.authorName = data.author_name ?? null;
  meta.channelName = data.author_name ?? null;
  meta.siteName = data.provider_name ?? null;
  meta.durationSeconds = typeof data.duration === "number" ? data.duration : null;
  if (data.thumbnail_url) meta.images = [{ url: data.thumbnail_url }];
  return meta;
}

interface FxTweet {
  tweet?: {
    text?: string;
    author?: { name?: string; screen_name?: string };
    media?: { photos?: { url: string }[]; videos?: { thumbnail_url?: string }[] };
  };
}

/** Best effort through the unofficial fxtwitter API (PLAN.md §8); falls back to Open Graph. */
async function viaFxTwitter(link: NormalizedLink): Promise<ResolvedMeta | null> {
  const id = /\/status(?:es)?\/(\d+)/.exec(new URL(link.normalizedUrl).pathname)?.[1];
  if (!id) return null;
  const data = await safeFetchJson<FxTweet>(`https://api.fxtwitter.com/status/${id}`);
  const t = data.tweet;
  if (!t) return null;
  const meta = emptyMeta("page");
  meta.siteName = "X";
  meta.title = t.text ? t.text.replace(/\s+/g, " ").slice(0, 200) : null;
  meta.authorName = t.author?.name ?? null;
  meta.channelName = t.author?.screen_name ? `@${t.author.screen_name}` : null;
  const img = t.media?.photos?.[0]?.url ?? t.media?.videos?.[0]?.thumbnail_url;
  if (img) meta.images = [{ url: img }];
  return meta;
}

async function viaOpenGraph(link: NormalizedLink): Promise<ResolvedMeta> {
  const res = await safeFetch(link.url, { allowTypes: ["text/html", "application/xhtml"] });
  const page = parsePageMeta(res.body.toString("utf8"), res.url);
  const isReel = link.platform === "instagram" && /\/reels?\//.test(new URL(link.normalizedUrl).pathname);
  const meta = emptyMeta(isReel ? "short" : "page");
  meta.title = page.title;
  meta.description = page.description;
  meta.siteName = page.siteName ?? new URL(res.url).hostname.replace(/^www\./, "");
  meta.authorName = page.author;
  meta.faviconUrl = page.favicon;
  if (page.image) meta.images = [{ url: page.image }];
  return meta;
}

export async function resolveWeb(link: NormalizedLink): Promise<ResolvedMeta> {
  try {
    const special = link.platform === "x" ? await viaFxTwitter(link) : await viaOEmbed(link);
    if (special) return special;
  } catch {
    // fall through to Open Graph
  }
  return viaOpenGraph(link);
}
