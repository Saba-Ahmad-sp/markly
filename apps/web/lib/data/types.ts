import type { EnrichStatus, MediaKind, Platform } from "@markly/shared";

export interface CollectionRow {
  id: string;
  userId: string;
  name: string;
  emoji: string | null;
  position: number;
  createdAt: string;
  updatedAt: string;
}

export interface LinkRow {
  id: string;
  userId: string;
  collectionId: string | null;
  url: string;
  normalizedUrl: string;
  platform: Platform;
  title: string | null;
  description: string | null;
  siteName: string | null;
  authorName: string | null;
  faviconUrl: string | null;
  thumbnailPath: string | null;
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
  attempts: number;
  lastError: string | null;
  createdAt: string;
  updatedAt: string;
}

export type NewLinkRow = Pick<
  LinkRow,
  "collectionId" | "url" | "normalizedUrl" | "platform" | "mediaKind" | "videoId" | "startSeconds"
>;

export type LinkPatch = Partial<Omit<LinkRow, "id" | "userId" | "createdAt" | "updatedAt">>;

export interface ListQuery {
  collection: "all" | "inbox" | string;
  type: "all" | "videos" | "shorts" | "other";
  q: string;
  watched: "any" | "hide";
  /** `${createdAt}|${id}` of the last item already shown */
  cursor?: string | null;
  /** Load the page that contains this link (used by the duplicate jump). */
  anchorId?: string | null;
  limit: number;
}

export interface ListPage {
  items: LinkRow[];
  nextCursor: string | null;
  /** True when the page starts below newer links (anchored view). */
  hasNewer: boolean;
}

/** User-scoped data access. Every method only ever sees the signed-in user's rows. */
export interface Repo {
  readonly userId: string;
  listCollections(): Promise<(CollectionRow & { count: number })[]>;
  counts(): Promise<{ all: number; inbox: number }>;
  getCollection(id: string): Promise<CollectionRow | null>;
  createCollection(name: string, emoji: string | null): Promise<CollectionRow>;
  updateCollection(
    id: string,
    patch: Partial<Pick<CollectionRow, "name" | "emoji" | "position">>,
  ): Promise<CollectionRow>;
  deleteCollection(id: string): Promise<void>;
  listLinks(query: ListQuery): Promise<ListPage>;
  getLinks(ids: string[]): Promise<LinkRow[]>;
  findExisting(normalizedUrls: string[], videoIds: string[]): Promise<LinkRow[]>;
  /** Inserts rows; rows that already exist (same url or video) are skipped. */
  insertLinks(rows: NewLinkRow[]): Promise<LinkRow[]>;
  updateLinks(ids: string[], patch: LinkPatch): Promise<void>;
  deleteLinks(ids: string[]): Promise<void>;
}

/** Cross-user access for the background enricher only (server-side, never exposed). */
/** How long a claimed link belongs to one enrichment run before another may retry it. */
export const CLAIM_LEASE_MS = 90_000;

/** May this pending row be claimed now? New/refreshed rows (attempts 0) yes; others once the lease is over. */
export function claimable(row: Pick<LinkRow, "status" | "attempts" | "updatedAt">, now = Date.now()): boolean {
  if (row.status !== "pending") return false;
  return row.attempts === 0 || now - Date.parse(row.updatedAt) >= CLAIM_LEASE_MS;
}

export interface EnrichStore {
  getLink(id: string): Promise<LinkRow | null>;
  /** Atomically takes a pending link for processing (bumps attempts). Null if someone else has it. */
  claimLink(id: string): Promise<LinkRow | null>;
  updateLink(id: string, patch: LinkPatch): Promise<void>;
  listStale(olderThanMs: number, maxAttempts: number, limit: number): Promise<LinkRow[]>;
  putThumbnail(path: string, data: Buffer): Promise<void>;
  deleteThumbnail(path: string): Promise<void>;
}

/** An error whose message is written for the user and safe to show as is. */
export class UserError extends Error {}

export class DuplicateNameError extends UserError {
  constructor() {
    super("You already have a collection with that name.");
  }
}
