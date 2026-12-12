import "server-only";
import { normalizeLink } from "@markly/shared";
import sharp from "sharp";
import type { EnrichStore, LinkPatch, LinkRow } from "@/lib/data/types";
import { downloadImage, imageSize, type ProcessedImage, processImage } from "./image";
import type { ImageCandidate, ResolvedMeta } from "./resolvers/types";
import { emptyMeta } from "./resolvers/types";
import { resolveWeb } from "./resolvers/web";
import { resolveYouTube } from "./resolvers/youtube";

export const MAX_ATTEMPTS = 3;

export async function resolveMeta(link: Pick<LinkRow, "url">): Promise<ResolvedMeta> {
  const normalized = normalizeLink(link.url);
  if (!normalized) return emptyMeta();
  if (normalized.youtube) return resolveYouTube(normalized.youtube);
  return resolveWeb(normalized);
}

/** Tries each candidate in order; returns the first image that passes its checks. */
export async function pickImage(candidates: ImageCandidate[]): Promise<ProcessedImage | null> {
  for (const candidate of candidates) {
    try {
      const raw = await downloadImage(candidate.url);
      if (candidate.requirePortrait) {
        const { width, height } = await imageSize(raw);
        if (!(height > width)) continue;
      }
      // YouTube serves a 120x90 grey placeholder for missing sizes on some CDNs.
      const { width } = await imageSize(raw);
      if (width > 0 && width <= 120) continue;
      return await processImage(raw, { cropTo: candidate.cropTo });
    } catch {
      // try the next candidate
    }
  }
  return null;
}

/** Deterministic offline enrichment for end-to-end tests (MARKLY_FAKE_ENRICH=1). */
async function fakeMeta(link: LinkRow): Promise<{ meta: ResolvedMeta; image: ProcessedImage }> {
  const meta = emptyMeta(link.mediaKind ?? "page");
  const isShort = link.mediaKind === "short";
  meta.title = link.videoId
    ? `Sample ${isShort ? "Short" : "video"} ${link.videoId}`
    : `Page at ${new URL(link.url).hostname}`;
  meta.channelName = link.videoId ? "Test Channel" : null;
  meta.siteName = link.platform === "youtube" ? "YouTube" : new URL(link.url).hostname;
  meta.durationSeconds = link.videoId && !isShort ? 754 : null;
  let hash = 0;
  for (const c of link.url) hash = (hash * 31 + c.charCodeAt(0)) >>> 0;
  const color = { r: 40 + (hash % 160), g: 60 + ((hash >> 8) % 140), b: 80 + ((hash >> 16) % 150) };
  const raw = await sharp({
    create: { width: isShort ? 450 : 800, height: isShort ? 800 : 450, channels: 3, background: color },
  })
    .png()
    .toBuffer();
  return { meta, image: await processImage(raw) };
}

function metaPatch(meta: ResolvedMeta): LinkPatch {
  return {
    title: meta.title,
    description: meta.description,
    siteName: meta.siteName,
    authorName: meta.authorName,
    faviconUrl: meta.faviconUrl,
    mediaKind: meta.mediaKind,
    durationSeconds: meta.durationSeconds,
    publishedAt: meta.publishedAt,
    channelName: meta.channelName,
    channelUrl: meta.channelUrl,
  };
}

/**
 * Fetches title + thumbnail for one link and stores the result.
 * Never throws: failures are recorded on the row and retried later (up to MAX_ATTEMPTS).
 */
export async function enrichLink(store: EnrichStore, linkId: string): Promise<void> {
  const link = await store.claimLink(linkId);
  if (!link) return; // not pending, or another run already has it
  const attempts = link.attempts;
  try {
    let meta: ResolvedMeta;
    let image: ProcessedImage | null;
    if (process.env.MARKLY_FAKE_ENRICH === "1") {
      ({ meta, image } = await fakeMeta(link));
      await new Promise((r) => setTimeout(r, 400));
    } else {
      meta = await resolveMeta(link);
      image = await pickImage(meta.images);
    }

    const patch: LinkPatch = { ...metaPatch(meta), status: "ready", attempts, lastError: null };
    if (image) {
      // A new name per version: browsers cache thumbnails forever, so a refreshed preview must be a new URL.
      const path = `${link.userId}/${link.id}-${Date.now().toString(36)}.webp`;
      await store.putThumbnail(path, image.buffer);
      if (link.thumbnailPath && link.thumbnailPath !== path && link.thumbnailPath.startsWith(`${link.userId}/`)) {
        await store.deleteThumbnail(link.thumbnailPath).catch(() => undefined);
      }
      Object.assign(patch, {
        thumbnailPath: path,
        thumbWidth: image.width,
        thumbHeight: image.height,
        dominantColor: image.dominantColor,
      });
    }
    await store.updateLink(link.id, patch);
  } catch (err) {
    await store.updateLink(link.id, {
      attempts,
      status: attempts >= MAX_ATTEMPTS ? "failed" : "pending",
      lastError: (err as Error).message.slice(0, 300),
    });
  }
}

/** Runs enrichment for many links, a few at a time (PLAN.md §8a: concurrency 4). */
export async function enrichMany(store: EnrichStore, ids: string[], concurrency = 4): Promise<void> {
  const queue = [...ids];
  const workers = Array.from({ length: Math.min(concurrency, queue.length) }, async () => {
    for (let id = queue.shift(); id; id = queue.shift()) await enrichLink(store, id);
  });
  await Promise.all(workers);
}
