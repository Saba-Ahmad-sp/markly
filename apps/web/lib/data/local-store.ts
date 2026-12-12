import "server-only";
import { randomUUID } from "node:crypto";
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { compareNewest, cursorOf, isOlderThanCursor, matchesQuery } from "./filter";
import {
  type CollectionRow,
  claimable,
  DuplicateNameError,
  type EnrichStore,
  type LinkPatch,
  type LinkRow,
  type ListPage,
  type ListQuery,
  type NewLinkRow,
  type Repo,
  UserError,
} from "./types";

/**
 * Local data mode: a JSON file on this PC (apps/web/.data/db.json).
 * Used until Supabase keys are configured, and by the end-to-end tests.
 * Single-process only, which is fine for local development.
 */

interface Db {
  collections: CollectionRow[];
  links: LinkRow[];
}

export const dataDir = () => process.env.MARKLY_DATA_DIR ?? path.join(process.cwd(), ".data");
const dbFile = () => path.join(dataDir(), "db.json");

const g = globalThis as unknown as { __marklyLock?: Promise<unknown> };

const TRANSIENT = new Set(["EBUSY", "EPERM", "EACCES", "EMFILE"]);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Retries Windows' transient file-lock errors (antivirus, indexer, a rename in flight). */
async function withRetry<T>(fn: () => Promise<T>): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await fn();
    } catch (err) {
      const code = (err as NodeJS.ErrnoException).code ?? "";
      if (!TRANSIENT.has(code) || attempt >= 8) throw err;
      await sleep(25 * (attempt + 1));
    }
  }
}

async function load(): Promise<Db> {
  try {
    return JSON.parse(await withRetry(() => readFile(dbFile(), "utf8"))) as Db;
  } catch (err) {
    // Only a missing file means "no data yet". Anything else must not be mistaken for an
    // empty database, or the next save would overwrite everything.
    if ((err as NodeJS.ErrnoException).code === "ENOENT") return { collections: [], links: [] };
    throw err;
  }
}

async function save(db: Db): Promise<void> {
  await mkdir(dataDir(), { recursive: true });
  const tmp = `${dbFile()}.${process.pid}.tmp`;
  await writeFile(tmp, JSON.stringify(db, null, 1));
  await withRetry(() => rename(tmp, dbFile()));
}

/** Serializes read-modify-write cycles inside this process. */
function withDb<T>(fn: (db: Db) => T | Promise<T>, write: boolean): Promise<T> {
  const run = async () => {
    const db = await load();
    const result = await fn(db);
    if (write) await save(db);
    return result;
  };
  const next = (g.__marklyLock ?? Promise.resolve()).then(run, run);
  g.__marklyLock = next.catch(() => undefined);
  return next;
}

const now = () => new Date().toISOString();

export class LocalRepo implements Repo {
  constructor(readonly userId: string) {}

  listCollections() {
    return withDb((db) => {
      const mine = db.collections.filter((c) => c.userId === this.userId);
      return mine
        .sort((a, b) => a.position - b.position || a.createdAt.localeCompare(b.createdAt))
        .map((c) => ({
          ...c,
          count: db.links.filter((l) => l.userId === this.userId && l.collectionId === c.id).length,
        }));
    }, false);
  }

  counts() {
    return withDb((db) => {
      const mine = db.links.filter((l) => l.userId === this.userId);
      return { all: mine.length, inbox: mine.filter((l) => l.collectionId === null).length };
    }, false);
  }

  getCollection(id: string) {
    return withDb((db) => db.collections.find((c) => c.id === id && c.userId === this.userId) ?? null, false);
  }

  createCollection(name: string, emoji: string | null) {
    return withDb((db) => {
      const mine = db.collections.filter((c) => c.userId === this.userId);
      if (mine.some((c) => c.name.toLowerCase() === name.toLowerCase())) throw new DuplicateNameError();
      const row: CollectionRow = {
        id: randomUUID(),
        userId: this.userId,
        name,
        emoji,
        position: Math.max(0, ...mine.map((c) => c.position)) + 1,
        createdAt: now(),
        updatedAt: now(),
      };
      db.collections.push(row);
      return row;
    }, true);
  }

  updateCollection(id: string, patch: Partial<Pick<CollectionRow, "name" | "emoji" | "position">>) {
    return withDb((db) => {
      const row = db.collections.find((c) => c.id === id && c.userId === this.userId);
      if (!row) throw new UserError("That collection no longer exists.");
      if (
        patch.name &&
        db.collections.some(
          (c) => c.userId === this.userId && c.id !== id && c.name.toLowerCase() === patch.name?.toLowerCase(),
        )
      )
        throw new DuplicateNameError();
      Object.assign(row, patch, { updatedAt: now() });
      return row;
    }, true);
  }

  deleteCollection(id: string) {
    return withDb((db) => {
      db.collections = db.collections.filter((c) => !(c.id === id && c.userId === this.userId));
      for (const l of db.links) if (l.userId === this.userId && l.collectionId === id) l.collectionId = null;
    }, true);
  }

  listLinks(query: ListQuery): Promise<ListPage> {
    return withDb((db) => {
      const all = db.links.filter((l) => l.userId === this.userId && matchesQuery(l, query)).sort(compareNewest);
      let start = 0;
      let hasNewer = false;
      if (query.anchorId) {
        const idx = all.findIndex((l) => l.id === query.anchorId);
        if (idx > 0) {
          start = Math.max(0, idx - 4);
          hasNewer = start > 0;
        }
      } else if (query.cursor) {
        const cursor = query.cursor;
        start = all.findIndex((l) => isOlderThanCursor(l, cursor));
        if (start === -1) start = all.length;
      }
      const items = all.slice(start, start + query.limit);
      const last = items.at(-1);
      const nextCursor = last && start + query.limit < all.length ? cursorOf(last) : null;
      return { items, nextCursor, hasNewer };
    }, false);
  }

  getLinks(ids: string[]) {
    const set = new Set(ids);
    return withDb((db) => db.links.filter((l) => l.userId === this.userId && set.has(l.id)), false);
  }

  findExisting(normalizedUrls: string[], videoIds: string[]) {
    const urls = new Set(normalizedUrls);
    const vids = new Set(videoIds);
    return withDb(
      (db) =>
        db.links.filter(
          (l) => l.userId === this.userId && (urls.has(l.normalizedUrl) || (l.videoId !== null && vids.has(l.videoId))),
        ),
      false,
    );
  }

  insertLinks(rows: NewLinkRow[]) {
    return withDb((db) => {
      const created: LinkRow[] = [];
      const base = Date.now();
      rows.forEach((r, i) => {
        const exists = db.links.some(
          (l) =>
            l.userId === this.userId &&
            (l.normalizedUrl === r.normalizedUrl || (r.videoId !== null && l.videoId === r.videoId)),
        );
        if (exists) return;
        // Later rows get earlier timestamps so a pasted list keeps its order (first = newest).
        const ts = new Date(base - i).toISOString();
        const row: LinkRow = {
          id: randomUUID(),
          userId: this.userId,
          ...r,
          title: null,
          description: null,
          siteName: null,
          authorName: null,
          faviconUrl: null,
          thumbnailPath: null,
          thumbWidth: null,
          thumbHeight: null,
          dominantColor: null,
          note: null,
          durationSeconds: null,
          publishedAt: null,
          channelName: null,
          channelUrl: null,
          watchedAt: null,
          status: "pending",
          attempts: 0,
          lastError: null,
          createdAt: ts,
          updatedAt: ts,
        };
        db.links.push(row);
        created.push(row);
      });
      return created;
    }, true);
  }

  updateLinks(ids: string[], patch: LinkPatch) {
    const set = new Set(ids);
    return withDb((db) => {
      if (patch.collectionId) {
        const ok = db.collections.some((c) => c.id === patch.collectionId && c.userId === this.userId);
        if (!ok) throw new UserError("That collection no longer exists.");
      }
      for (const l of db.links)
        if (l.userId === this.userId && set.has(l.id)) Object.assign(l, patch, { updatedAt: now() });
    }, true);
  }

  deleteLinks(ids: string[]) {
    const set = new Set(ids);
    return withDb((db) => {
      db.links = db.links.filter((l) => !(l.userId === this.userId && set.has(l.id)));
    }, true);
  }
}

export class LocalEnrichStore implements EnrichStore {
  getLink(id: string) {
    return withDb((db) => db.links.find((l) => l.id === id) ?? null, false);
  }
  claimLink(id: string) {
    return withDb((db) => {
      const l = db.links.find((x) => x.id === id);
      if (!l || !claimable(l)) return null;
      l.attempts += 1;
      l.updatedAt = now(); // starts the lease
      return { ...l };
    }, true);
  }
  updateLink(id: string, patch: LinkPatch) {
    return withDb((db) => {
      const l = db.links.find((x) => x.id === id);
      if (l) Object.assign(l, patch, { updatedAt: now() });
    }, true);
  }
  listStale(olderThanMs: number, maxAttempts: number, limit: number) {
    const cutoff = new Date(Date.now() - olderThanMs).toISOString();
    return withDb(
      (db) =>
        db.links
          .filter((l) => l.status === "pending" && l.attempts < maxAttempts && l.updatedAt < cutoff)
          .slice(0, limit),
      false,
    );
  }
  async putThumbnail(relPath: string, data: Buffer) {
    const file = path.join(dataDir(), "thumbs", relPath);
    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(file, data);
  }
  async deleteThumbnail(relPath: string) {
    const root = path.resolve(dataDir(), "thumbs");
    const file = path.resolve(root, relPath);
    if (file.startsWith(root + path.sep)) await rm(file, { force: true });
  }
}
