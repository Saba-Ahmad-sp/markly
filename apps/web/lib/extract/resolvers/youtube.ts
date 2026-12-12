import "server-only";
import { parseIsoDuration, type YouTubeRef, youTubeThumbUrl } from "@markly/shared";
import { safeFetchJson } from "../safe-fetch";
import { emptyMeta, type ResolvedMeta } from "./types";

interface OEmbed {
  title?: string;
  author_name?: string;
  author_url?: string;
}

interface DataApiResponse {
  items?: {
    snippet?: { title?: string; description?: string; channelTitle?: string; channelId?: string; publishedAt?: string };
    contentDetails?: { duration?: string };
  }[];
}

/** Image candidates in preference order (PLAN.md §8b). */
export function youTubeImageCandidates(ref: YouTubeRef): ResolvedMeta["images"] {
  if (ref.kind === "short") {
    return [
      { url: youTubeThumbUrl(ref.videoId, "oar2"), requirePortrait: true },
      { url: youTubeThumbUrl(ref.videoId, "hqdefault"), cropTo: { w: 9, h: 16 } },
    ];
  }
  return [{ url: youTubeThumbUrl(ref.videoId, "maxresdefault") }, { url: youTubeThumbUrl(ref.videoId, "hqdefault") }];
}

export async function resolveYouTube(ref: YouTubeRef): Promise<ResolvedMeta> {
  const meta = emptyMeta(ref.kind);
  meta.siteName = "YouTube";
  meta.faviconUrl = "https://www.youtube.com/favicon.ico";
  meta.images = youTubeImageCandidates(ref);

  const watchUrl = `https://www.youtube.com/watch?v=${ref.videoId}`;
  const [oembed, api] = await Promise.allSettled([
    safeFetchJson<OEmbed>(`https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(watchUrl)}`),
    process.env.YOUTUBE_API_KEY
      ? safeFetchJson<DataApiResponse>(
          `https://www.googleapis.com/youtube/v3/videos?part=snippet,contentDetails&id=${ref.videoId}&key=${process.env.YOUTUBE_API_KEY}`,
        )
      : Promise.resolve(null),
  ]);

  if (oembed.status === "fulfilled") {
    meta.title = oembed.value.title ?? null;
    meta.channelName = oembed.value.author_name ?? null;
    meta.channelUrl = oembed.value.author_url ?? null;
  }
  const item = api.status === "fulfilled" ? api.value?.items?.[0] : undefined;
  if (item) {
    meta.title = item.snippet?.title ?? meta.title;
    meta.description = item.snippet?.description?.slice(0, 500) ?? null;
    meta.channelName = item.snippet?.channelTitle ?? meta.channelName;
    if (!meta.channelUrl && item.snippet?.channelId)
      meta.channelUrl = `https://www.youtube.com/channel/${item.snippet.channelId}`;
    meta.publishedAt = item.snippet?.publishedAt ?? null;
    meta.durationSeconds = parseIsoDuration(item.contentDetails?.duration);
  }
  meta.authorName = meta.channelName;
  return meta;
}
