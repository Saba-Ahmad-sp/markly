"use server";

import {
  type ActionResult,
  type LinkDTO,
  type LinkFilter,
  linkFilter,
  linkIds,
  normalizeLink,
  type SaveResult,
  saveLinksInput,
} from "@markly/shared";
import { after } from "next/server";
import { z } from "zod";
import { getEnrichStore, getRepo, NotSignedInError } from "@/lib/data";
import { toLinkDTO } from "@/lib/data/dto";
import { type LinkRow, type NewLinkRow, UserError } from "@/lib/data/types";
import { enrichMany, MAX_ATTEMPTS } from "@/lib/extract/enrich";

const PAGE_SIZE = 40;
const STALE_MS = 120_000;

async function run<T>(fn: () => Promise<T>): Promise<ActionResult<T>> {
  try {
    return { ok: true, data: await fn() };
  } catch (err) {
    if (err instanceof z.ZodError)
      return { ok: false, error: "That request didn't look right. Reload the page and try again." };
    if (err instanceof UserError || err instanceof NotSignedInError) return { ok: false, error: err.message };
    // Raw database/network errors are for the logs, not for people.
    console.error("[markly] action failed:", err);
    return { ok: false, error: "Something went wrong. Try again in a moment." };
  }
}

/** `${ISO date}|${uuid}` — validated before it reaches a database filter. */
const cursorSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}T[\d:.]+(Z|[+-]\d{2}:\d{2})\|[0-9a-f-]{36}$/i)
  .nullable();

function scheduleEnrich(ids: string[]) {
  if (ids.length === 0) return;
  after(() => enrichMany(getEnrichStore(), ids));
}

/** Saves pasted/shared links. Duplicates are reported with where they already live. */
export async function saveLinks(input: unknown): Promise<ActionResult<SaveResult[]>> {
  return run(async () => {
    const { urls, collectionId } = saveLinksInput.parse(input);
    const repo = await getRepo();
    if (collectionId && !(await repo.getCollection(collectionId)))
      throw new UserError("That collection no longer exists.");

    const parsed = urls.map((input) => ({ input, link: normalizeLink(input) }));
    const valid = parsed.filter((p) => p.link !== null);
    const existing = await repo.findExisting(
      valid.map((p) => p.link?.normalizedUrl as string),
      valid.flatMap((p) => (p.link?.youtube ? [p.link.youtube.videoId] : [])),
    );
    const findExisting = (p: (typeof parsed)[number]): LinkRow | undefined =>
      existing.find(
        (e) => e.normalizedUrl === p.link?.normalizedUrl || (p.link?.youtube && e.videoId === p.link.youtube.videoId),
      );

    const toInsert: NewLinkRow[] = [];
    const seen = new Set<string>();
    for (const p of valid) {
      if (!p.link || findExisting(p) || seen.has(p.link.dedupeKey)) continue;
      seen.add(p.link.dedupeKey);
      toInsert.push({
        collectionId,
        url: p.link.url,
        normalizedUrl: p.link.normalizedUrl,
        platform: p.link.platform,
        mediaKind: p.link.youtube?.kind ?? null,
        videoId: p.link.youtube?.videoId ?? null,
        startSeconds: p.link.youtube?.startSeconds ?? null,
      });
    }
    const created = await repo.insertLinks(toInsert);
    scheduleEnrich(created.map((c) => c.id));

    const collections = existing.some((e) => e.collectionId) ? await repo.listCollections() : [];
    const nameOf = (id: string | null) => collections.find((c) => c.id === id)?.name ?? null;

    const results: SaveResult[] = [];
    const reported = new Set<string>();
    for (const p of parsed) {
      if (!p.link) {
        results.push({ status: "invalid", input: p.input });
        continue;
      }
      if (reported.has(p.link.dedupeKey)) continue;
      reported.add(p.link.dedupeKey);
      const dup = findExisting(p);
      if (dup) {
        results.push({
          status: "duplicate",
          input: p.input,
          link: toLinkDTO(dup),
          collectionName: nameOf(dup.collectionId),
        });
        continue;
      }
      const row = created.find(
        (c) => c.normalizedUrl === p.link?.normalizedUrl || (p.link?.youtube && c.videoId === p.link.youtube.videoId),
      );
      // A row missing here lost a race with another save of the same link.
      if (row) results.push({ status: "saved", input: p.input, link: toLinkDTO(row) });
    }
    return results;
  });
}

export async function loadLinks(
  filter: unknown,
  cursor: string | null,
): Promise<ActionResult<{ items: LinkDTO[]; nextCursor: string | null }>> {
  return run(async () => {
    const f: LinkFilter = linkFilter.parse(filter);
    const repo = await getRepo();
    const page = await repo.listLinks({ ...f, cursor: cursorSchema.parse(cursor), limit: PAGE_SIZE });
    return { items: page.items.map(toLinkDTO), nextCursor: page.nextCursor };
  });
}

/** Used by the grid to refresh cards that are still loading their preview. */
export async function getLinksByIds(ids: unknown): Promise<ActionResult<LinkDTO[]>> {
  return run(async () => {
    const list = linkIds.parse(ids);
    const repo = await getRepo();
    const rows = await repo.getLinks(list);
    // Self-healing: re-run enrichment for rows that have been pending too long.
    const stale = rows.filter(
      (r) => r.status === "pending" && r.attempts < MAX_ATTEMPTS && Date.now() - Date.parse(r.updatedAt) > STALE_MS,
    );
    // The claim lease (CLAIM_LEASE_MS) makes sure only one of these retries actually runs.
    if (stale.length) scheduleEnrich(stale.map((s) => s.id));
    return rows.map(toLinkDTO);
  });
}

export async function moveLinks(ids: unknown, collectionId: unknown): Promise<ActionResult<null>> {
  return run(async () => {
    const list = linkIds.parse(ids);
    const target = z.uuid().nullable().parse(collectionId);
    const repo = await getRepo();
    if (target && !(await repo.getCollection(target))) throw new UserError("That collection no longer exists.");
    await repo.updateLinks(list, { collectionId: target });
    return null;
  });
}

export async function deleteLinks(ids: unknown): Promise<ActionResult<null>> {
  return run(async () => {
    const list = linkIds.parse(ids);
    const repo = await getRepo();
    const rows = await repo.getLinks(list); // only the user's own rows (RLS / user filter)
    await repo.deleteLinks(list);
    // Only files inside the owner's own folder: never trust a stored path blindly.
    const paths = rows.flatMap((r) => (r.thumbnailPath?.startsWith(`${repo.userId}/`) ? [r.thumbnailPath] : []));
    if (paths.length) {
      after(async () => {
        const store = getEnrichStore();
        await Promise.all(paths.map((p) => store.deleteThumbnail(p).catch(() => undefined)));
      });
    }
    return null;
  });
}

/** Undo for delete: puts links back with their metadata (new ids). */
export async function restoreLinks(snapshots: unknown): Promise<ActionResult<LinkDTO[]>> {
  return run(async () => {
    const items = z
      .array(
        z.object({
          url: z.string(),
          collectionId: z.uuid().nullable(),
          note: z.string().nullable(),
          watchedAt: z.string().nullable(),
        }),
      )
      .max(500)
      .parse(snapshots);
    const repo = await getRepo();
    const rows: NewLinkRow[] = [];
    for (const s of items) {
      const link = normalizeLink(s.url);
      if (!link) continue;
      rows.push({
        collectionId: s.collectionId,
        url: link.url,
        normalizedUrl: link.normalizedUrl,
        platform: link.platform,
        mediaKind: link.youtube?.kind ?? null,
        videoId: link.youtube?.videoId ?? null,
        startSeconds: link.youtube?.startSeconds ?? null,
      });
    }
    // Skip links that were saved again since they were deleted.
    const existing = await repo.findExisting(
      rows.map((r) => r.normalizedUrl),
      rows.flatMap((r) => (r.videoId ? [r.videoId] : [])),
    );
    const fresh = rows.filter(
      (r) => !existing.some((e) => e.normalizedUrl === r.normalizedUrl || (r.videoId && e.videoId === r.videoId)),
    );
    const created = await repo.insertLinks(fresh);
    for (const c of created) {
      const snap = items.find((s) => normalizeLink(s.url)?.normalizedUrl === c.normalizedUrl);
      if (snap?.note || snap?.watchedAt) await repo.updateLinks([c.id], { note: snap.note, watchedAt: snap.watchedAt });
    }
    scheduleEnrich(created.map((c) => c.id));
    return (await repo.getLinks(created.map((c) => c.id))).map(toLinkDTO);
  });
}

export async function setWatched(ids: unknown, watched: unknown): Promise<ActionResult<string | null>> {
  return run(async () => {
    const list = linkIds.parse(ids);
    const value = z.boolean().parse(watched) ? new Date().toISOString() : null;
    const repo = await getRepo();
    await repo.updateLinks(list, { watchedAt: value });
    return value;
  });
}

export async function updateNote(id: unknown, note: unknown): Promise<ActionResult<null>> {
  return run(async () => {
    const linkId = z.uuid().parse(id);
    const text = z.string().max(2000).parse(note).trim();
    const repo = await getRepo();
    await repo.updateLinks([linkId], { note: text || null });
    return null;
  });
}

export async function refreshPreview(ids: unknown): Promise<ActionResult<null>> {
  return run(async () => {
    const repo = await getRepo();
    // Only the caller's own links (RLS / user filter) are refreshed and scheduled.
    const owned = (await repo.getLinks(linkIds.parse(ids))).map((l) => l.id);
    await repo.updateLinks(owned, { status: "pending", attempts: 0, lastError: null });
    scheduleEnrich(owned);
    return null;
  });
}

export interface LinkPreview {
  input: string;
  existing: { linkId: string; collectionId: string | null; collectionName: string | null } | null;
}

/** Read-only: which of these links are already saved, and where (for the review sheet). */
export async function previewLinks(urls: unknown): Promise<ActionResult<LinkPreview[]>> {
  return run(async () => {
    const list = z.array(z.string().max(4096)).max(500).parse(urls);
    const repo = await getRepo();
    const parsed = list.map((input) => ({ input, link: normalizeLink(input) }));
    const existing = await repo.findExisting(
      parsed.flatMap((p) => (p.link ? [p.link.normalizedUrl] : [])),
      parsed.flatMap((p) => (p.link?.youtube ? [p.link.youtube.videoId] : [])),
    );
    const collections = existing.some((e) => e.collectionId) ? await repo.listCollections() : [];
    return parsed.map(({ input, link }) => {
      const hit = link
        ? existing.find(
            (e) => e.normalizedUrl === link.normalizedUrl || (link.youtube && e.videoId === link.youtube.videoId),
          )
        : undefined;
      return {
        input,
        existing: hit
          ? {
              linkId: hit.id,
              collectionId: hit.collectionId,
              collectionName: collections.find((c) => c.id === hit.collectionId)?.name ?? null,
            }
          : null,
      };
    });
  });
}
