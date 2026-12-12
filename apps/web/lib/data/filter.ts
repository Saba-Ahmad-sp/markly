import type { LinkRow, ListQuery } from "./types";

/** Shared in-memory filtering, used by the local store and tests. */
export function matchesQuery(link: LinkRow, query: ListQuery): boolean {
  if (query.collection === "inbox" && link.collectionId !== null) return false;
  if (query.collection !== "all" && query.collection !== "inbox" && link.collectionId !== query.collection)
    return false;
  if (query.type === "videos" && !(link.platform === "youtube" && link.mediaKind !== "short")) return false;
  if (query.type === "shorts" && link.mediaKind !== "short") return false;
  if (query.type === "other" && link.platform === "youtube") return false;
  if (query.watched === "hide" && link.watchedAt) return false;
  if (query.q) {
    const needle = query.q.toLowerCase();
    const hay = [
      link.title,
      link.description,
      link.note,
      link.siteName,
      link.channelName,
      link.authorName,
      link.normalizedUrl,
    ]
      .filter(Boolean)
      .join(" ")
      .toLowerCase();
    if (!needle.split(/\s+/).every((word) => hay.includes(word))) return false;
  }
  return true;
}

/** Newest first; ties broken by id so the order is stable for cursors. */
export function compareNewest(a: LinkRow, b: LinkRow): number {
  if (a.createdAt !== b.createdAt) return a.createdAt < b.createdAt ? 1 : -1;
  return a.id < b.id ? 1 : -1;
}

export function cursorOf(link: LinkRow): string {
  return `${link.createdAt}|${link.id}`;
}

export function isOlderThanCursor(link: LinkRow, cursor: string): boolean {
  const [createdAt, id] = cursor.split("|");
  if (!createdAt || !id) return true;
  return link.createdAt < createdAt || (link.createdAt === createdAt && link.id < id);
}
