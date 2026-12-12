import type { Platform } from "./url";

export type MediaKind = "video" | "short" | "live" | "page";
export type EnrichStatus = "pending" | "ready" | "failed";

/** A saved link as the UI sees it. */
export interface LinkDTO {
  id: string;
  collectionId: string | null;
  url: string;
  normalizedUrl: string;
  platform: Platform;
  title: string | null;
  description: string | null;
  siteName: string | null;
  faviconUrl: string | null;
  thumbnailUrl: string | null;
  thumbWidth: number | null;
  thumbHeight: number | null;
  dominantColor: string | null;
  note: string | null;
  mediaKind: MediaKind | null;
  videoId: string | null;
  durationSeconds: number | null;
  startSeconds: number | null;
  publishedAt: string | null;
  channelName: string | null;
  channelUrl: string | null;
  watchedAt: string | null;
  status: EnrichStatus;
  createdAt: string;
}

export interface CollectionDTO {
  id: string;
  name: string;
  emoji: string | null;
  position: number;
  count: number;
}

export type ActionResult<T> = { ok: true; data: T } | { ok: false; error: string };

export type SaveResult =
  | { status: "saved"; input: string; link: LinkDTO }
  | {
      status: "duplicate";
      input: string;
      link: LinkDTO;
      collectionName: string | null;
    }
  | { status: "invalid"; input: string };
