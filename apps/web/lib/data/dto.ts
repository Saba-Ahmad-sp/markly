import "server-only";
import type { CollectionDTO, LinkDTO } from "@markly/shared";
import { publicThumbUrl } from "./mode";
import type { CollectionRow, LinkRow } from "./types";

export function toLinkDTO(row: LinkRow): LinkDTO {
  return {
    id: row.id,
    collectionId: row.collectionId,
    url: row.url,
    normalizedUrl: row.normalizedUrl,
    platform: row.platform,
    title: row.title,
    description: row.description,
    siteName: row.siteName,
    faviconUrl: row.faviconUrl,
    thumbnailUrl: publicThumbUrl(row.thumbnailPath),
    thumbWidth: row.thumbWidth,
    thumbHeight: row.thumbHeight,
    dominantColor: row.dominantColor,
    note: row.note,
    mediaKind: row.mediaKind,
    videoId: row.videoId,
    durationSeconds: row.durationSeconds,
    startSeconds: row.startSeconds,
    publishedAt: row.publishedAt,
    channelName: row.channelName,
    channelUrl: row.channelUrl,
    watchedAt: row.watchedAt,
    status: row.status,
    createdAt: row.createdAt,
  };
}

export function toCollectionDTO(row: CollectionRow & { count: number }): CollectionDTO {
  return { id: row.id, name: row.name, emoji: row.emoji, position: row.position, count: row.count };
}
