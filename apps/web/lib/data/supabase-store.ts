import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { cursorOf } from "./filter";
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

type Row = Record<string, unknown>;

const LINK_COLUMNS =
  "id,user_id,collection_id,url,normalized_url,platform,title,description,site_name,author_name,favicon_url,thumbnail_path,thumb_width,thumb_height,dominant_color,note,media_kind,video_id,duration_seconds,start_seconds,published_at,channel_name,channel_url,watched_at,status,attempts,last_error,created_at,updated_at";

const snake = (k: string) => k.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`);
const camel = (k: string) => k.replace(/_([a-z])/g, (_, c: string) => c.toUpperCase());

function toCamel<T>(row: Row): T {
  const out: Row = {};
  for (const [k, v] of Object.entries(row)) out[camel(k)] = v;
  return out as T;
}
function toSnake(obj: Row): Row {
  const out: Row = {};
  for (const [k, v] of Object.entries(obj)) if (v !== undefined) out[snake(k)] = v;
  return out;
}
function check<T>(res: { data: T; error: { message: string; code?: string } | null }): T {
  if (res.error) throw Object.assign(new Error(res.error.message), { code: res.error.code });
  return res.data;
}
/** Collections: a unique violation means "that name is taken". */
function checkCollection<T>(res: { data: T; error: { message: string; code?: string } | null }): T {
  if (res.error?.code === "23505") throw new DuplicateNameError();
  return check(res);
}
/** PostgREST `or()` filter values can't contain these characters. */
const safeTerm = (q: string) => q.replace(/[,()%*\\:"]/g, " ").trim();

export class SupabaseRepo implements Repo {
  constructor(
    private readonly db: SupabaseClient,
    readonly userId: string,
  ) {}

  async listCollections() {
    // Counted in the database (an aggregate per collection), so it stays right past 1,000 links.
    const cols = check(
      await this.db.from("collections").select("*, links(count)").order("position").order("created_at"),
    ) as Row[];
    return cols.map(({ links, ...c }) => ({
      ...toCamel<CollectionRow>(c),
      count: (links as { count: number }[] | undefined)?.[0]?.count ?? 0,
    }));
  }

  async counts() {
    const all = await this.db.from("links").select("id", { count: "exact", head: true });
    const inbox = await this.db.from("links").select("id", { count: "exact", head: true }).is("collection_id", null);
    return { all: all.count ?? 0, inbox: inbox.count ?? 0 };
  }

  async getCollection(id: string) {
    const data = check(await this.db.from("collections").select("*").eq("id", id).maybeSingle());
    return data ? toCamel<CollectionRow>(data as Row) : null;
  }

  async createCollection(name: string, emoji: string | null) {
    const last = check(
      await this.db.from("collections").select("position").order("position", { ascending: false }).limit(1),
    ) as Row[];
    const position = ((last[0]?.position as number | undefined) ?? 0) + 1;
    const data = checkCollection(
      await this.db.from("collections").insert({ name, emoji, position, user_id: this.userId }).select("*").single(),
    );
    return toCamel<CollectionRow>(data as Row);
  }

  async updateCollection(id: string, patch: Partial<Pick<CollectionRow, "name" | "emoji" | "position">>) {
    const data = checkCollection(
      await this.db.from("collections").update(toSnake(patch)).eq("id", id).select("*").maybeSingle(),
    );
    if (!data) throw new UserError("That collection no longer exists.");
    return toCamel<CollectionRow>(data as Row);
  }

  async deleteCollection(id: string) {
    check(await this.db.from("collections").delete().eq("id", id));
  }

  /** Applies the collection/type/search filters to any links query. */
  private filtered(columns: string, query: ListQuery, opts?: { count?: "exact"; head?: boolean }) {
    let req = this.db.from("links").select(columns, opts);
    if (query.collection === "inbox") req = req.is("collection_id", null);
    else if (query.collection !== "all") req = req.eq("collection_id", query.collection);
    if (query.type === "videos") req = req.eq("platform", "youtube").neq("media_kind", "short");
    if (query.type === "shorts") req = req.eq("media_kind", "short");
    if (query.type === "other") req = req.neq("platform", "youtube");
    if (query.watched === "hide") req = req.is("watched_at", null);
    const term = safeTerm(query.q);
    if (term) {
      for (const word of term.split(/\s+/).slice(0, 5)) {
        req = req.or(
          ["title", "description", "note", "site_name", "channel_name", "normalized_url"]
            .map((c) => `${c}.ilike.%${word}%`)
            .join(","),
        );
      }
    }
    return req;
  }

  async listLinks(query: ListQuery): Promise<ListPage> {
    let req = this.filtered(LINK_COLUMNS, query);
    let hasNewer = false;
    let anchorCreatedAt: string | null = null;
    if (query.anchorId) {
      const anchor = check(
        await this.db.from("links").select("created_at").eq("id", query.anchorId).maybeSingle(),
      ) as Row | null;
      anchorCreatedAt = (anchor?.created_at as string | undefined) ?? null;
    }
    if (anchorCreatedAt) {
      // Show a few newer links above the anchor so it isn't the very first card.
      const newer = check(
        await this.filtered("created_at", query)
          .gt("created_at", anchorCreatedAt)
          .order("created_at", { ascending: true })
          .limit(4),
      ) as unknown as Row[];
      const from = (newer.at(-1)?.created_at as string | undefined) ?? anchorCreatedAt;
      req = req.lte("created_at", from);
      const total = await this.filtered("id", query, { count: "exact", head: true }).gt("created_at", from);
      hasNewer = (total.count ?? 0) > 0;
    } else if (query.cursor) {
      const [createdAt, id] = query.cursor.split("|");
      if (createdAt && id) req = req.or(`created_at.lt.${createdAt},and(created_at.eq.${createdAt},id.lt.${id})`);
    }

    const rows = check(
      await req
        .order("created_at", { ascending: false })
        .order("id", { ascending: false })
        .limit(query.limit + 1),
    ) as unknown as Row[];
    const items = rows.slice(0, query.limit).map((r) => toCamel<LinkRow>(r));
    const last = items.at(-1);
    return { items, nextCursor: rows.length > query.limit && last ? cursorOf(last) : null, hasNewer };
  }

  async getLinks(ids: string[]) {
    if (ids.length === 0) return [];
    const rows = check(await this.db.from("links").select(LINK_COLUMNS).in("id", ids)) as Row[];
    return rows.map((r) => toCamel<LinkRow>(r));
  }

  async findExisting(normalizedUrls: string[], videoIds: string[]) {
    const out = new Map<string, LinkRow>();
    if (normalizedUrls.length) {
      const rows = check(
        await this.db.from("links").select(LINK_COLUMNS).in("normalized_url", normalizedUrls),
      ) as Row[];
      for (const r of rows) out.set(r.id as string, toCamel<LinkRow>(r));
    }
    if (videoIds.length) {
      const rows = check(await this.db.from("links").select(LINK_COLUMNS).in("video_id", videoIds)) as Row[];
      for (const r of rows) out.set(r.id as string, toCamel<LinkRow>(r));
    }
    return [...out.values()];
  }

  async insertLinks(rows: NewLinkRow[]) {
    if (rows.length === 0) return [];
    const base = Date.now();
    const payload = rows.map((r, i) => ({
      ...toSnake(r as unknown as Row),
      user_id: this.userId,
      // first pasted = newest, so the grid keeps the pasted order
      created_at: new Date(base - i).toISOString(),
    }));
    const res = await this.db
      .from("links")
      .upsert(payload, { onConflict: "user_id,normalized_url", ignoreDuplicates: true })
      .select(LINK_COLUMNS);
    if (!res.error) return (res.data as unknown as Row[]).map((r) => toCamel<LinkRow>(r));
    if (res.error.code !== "23505") check(res);
    // A clash on the "one row per YouTube video" index (e.g. two URL forms of the same video saved
    // at once): insert one by one and skip rows that already exist.
    const out: LinkRow[] = [];
    for (const one of payload) {
      const r = await this.db.from("links").insert(one).select(LINK_COLUMNS).maybeSingle();
      if (r.error?.code === "23505") continue;
      const row = check(r) as unknown as Row | null;
      if (row) out.push(toCamel<LinkRow>(row));
    }
    return out;
  }

  async updateLinks(ids: string[], patch: LinkPatch) {
    if (ids.length === 0) return;
    check(
      await this.db
        .from("links")
        .update(toSnake(patch as Row))
        .in("id", ids),
    );
  }

  async deleteLinks(ids: string[]) {
    if (ids.length === 0) return;
    check(await this.db.from("links").delete().in("id", ids));
  }
}

export class SupabaseEnrichStore implements EnrichStore {
  private readonly db = createSupabaseAdminClient();

  async getLink(id: string) {
    const data = check(await this.db.from("links").select(LINK_COLUMNS).eq("id", id).maybeSingle());
    return data ? toCamel<LinkRow>(data as Row) : null;
  }
  async claimLink(id: string) {
    const current = await this.getLink(id);
    if (!current || !claimable(current)) return null;
    // Compare-and-set on updated_at: only one run can win; the update itself bumps updated_at
    // (trigger), which starts the lease for everyone else.
    const res = await this.db
      .from("links")
      .update({ attempts: current.attempts + 1 })
      .eq("id", id)
      .eq("status", "pending")
      .eq("updated_at", current.updatedAt)
      .select(LINK_COLUMNS)
      .maybeSingle();
    if (res.error || !res.data) return null;
    return toCamel<LinkRow>(res.data as unknown as Row);
  }
  async updateLink(id: string, patch: LinkPatch) {
    check(
      await this.db
        .from("links")
        .update(toSnake(patch as Row))
        .eq("id", id),
    );
  }
  async listStale(olderThanMs: number, maxAttempts: number, limit: number) {
    const cutoff = new Date(Date.now() - olderThanMs).toISOString();
    const rows = check(
      await this.db
        .from("links")
        .select(LINK_COLUMNS)
        .eq("status", "pending")
        .lt("attempts", maxAttempts)
        .lt("updated_at", cutoff)
        .limit(limit),
    ) as Row[];
    return rows.map((r) => toCamel<LinkRow>(r));
  }
  async putThumbnail(path: string, data: Buffer) {
    const { error } = await this.db.storage
      .from("thumbnails")
      .upload(path, data, { contentType: "image/webp", upsert: true, cacheControl: "31536000" });
    if (error) throw new Error(error.message);
  }
  async deleteThumbnail(path: string) {
    await this.db.storage.from("thumbnails").remove([path]);
  }
}
