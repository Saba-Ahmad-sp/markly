import type { MediaKind } from "@markly/shared";

export interface ImageCandidate {
  url: string;
  /** Skip this candidate unless the image is taller than wide (Shorts covers). */
  requirePortrait?: boolean;
  /** Centre-crop to this aspect ratio before resizing. */
  cropTo?: { w: number; h: number };
}

export interface ResolvedMeta {
  title: string | null;
  description: string | null;
  siteName: string | null;
  authorName: string | null;
  faviconUrl: string | null;
  mediaKind: MediaKind;
  durationSeconds: number | null;
  publishedAt: string | null;
  channelName: string | null;
  channelUrl: string | null;
  images: ImageCandidate[];
}

export const emptyMeta = (mediaKind: MediaKind = "page"): ResolvedMeta => ({
  title: null,
  description: null,
  siteName: null,
  authorName: null,
  faviconUrl: null,
  mediaKind,
  durationSeconds: null,
  publishedAt: null,
  channelName: null,
  channelUrl: null,
  images: [],
});
