import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { claimable, type EnrichStore, type LinkPatch, type LinkRow } from "@/lib/data/types";

vi.mock("./safe-fetch", () => ({
  safeFetch: vi.fn(async () => {
    throw new Error("network down");
  }),
  safeFetchJson: vi.fn(async () => {
    throw new Error("network down");
  }),
}));
const { enrichLink, MAX_ATTEMPTS } = await import("./enrich");

function link(over: Partial<LinkRow> = {}): LinkRow {
  return {
    id: "11111111-1111-4111-8111-111111111111",
    userId: "user-1",
    collectionId: null,
    url: "https://youtu.be/dQw4w9WgXcQ",
    normalizedUrl: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
    platform: "youtube",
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
    mediaKind: "video",
    videoId: "dQw4w9WgXcQ",
    durationSeconds: null,
    startSeconds: null,
    publishedAt: null,
    channelName: null,
    channelUrl: null,
    watchedAt: null,
    status: "pending",
    attempts: 0,
    lastError: null,
    createdAt: "2026-12-10T00:00:00.000Z",
    updatedAt: "2026-12-10T00:00:00.000Z",
    ...over,
  };
}

/** In-memory store with the same claim semantics as the real ones. */
function memoryStore(row: LinkRow) {
  const puts: string[] = [];
  const deletes: string[] = [];
  const store: EnrichStore = {
    getLink: async () => ({ ...row }),
    claimLink: async () => {
      if (!claimable(row)) return null;
      row.attempts += 1;
      row.updatedAt = new Date().toISOString();
      return { ...row };
    },
    updateLink: async (_id: string, patch: LinkPatch) => {
      Object.assign(row, patch);
    },
    listStale: async () => [],
    putThumbnail: async (p: string) => {
      puts.push(p);
    },
    deleteThumbnail: async (p: string) => {
      deletes.push(p);
    },
  };
  return { store, row, puts, deletes };
}

describe("enrichLink", () => {
  beforeEach(() => {
    process.env.MARKLY_FAKE_ENRICH = "1";
  });
  afterEach(() => {
    delete process.env.MARKLY_FAKE_ENRICH;
  });

  it("stores a versioned thumbnail and marks the link ready", async () => {
    const { store, row, puts } = memoryStore(link());
    await enrichLink(store, row.id);
    expect(row.status).toBe("ready");
    expect(row.title).toContain("dQw4w9WgXcQ");
    expect(puts).toHaveLength(1);
    expect(puts[0]).toMatch(/^user-1\/11111111-1111-4111-8111-111111111111-[a-z0-9]+\.webp$/);
    expect(row.thumbnailPath).toBe(puts[0]);
  });

  it("only one of two overlapping runs does the work", async () => {
    const { store, row, puts } = memoryStore(link());
    // The first claim wins; the second sees the row already taken once it is ready.
    await Promise.all([enrichLink(store, row.id), enrichLink(store, row.id)]);
    expect(puts).toHaveLength(1);
    expect(row.attempts).toBe(1);
  });

  it("deletes the previous thumbnail only inside the owner's folder", async () => {
    const own = memoryStore(link({ thumbnailPath: "user-1/old.webp" }));
    await enrichLink(own.store, own.row.id);
    expect(own.deletes).toEqual(["user-1/old.webp"]);

    const foreign = memoryStore(link({ thumbnailPath: "someone-else/their.webp" }));
    await enrichLink(foreign.store, foreign.row.id);
    expect(foreign.deletes).toEqual([]);
  });
});

describe("enrichLink failures", () => {
  it("records the error, retries, and gives up after the attempt limit", async () => {
    const { store, row } = memoryStore(
      link({ url: "https://example.com/page", platform: "web", videoId: null, mediaKind: null }),
    );
    for (let i = 0; i < MAX_ATTEMPTS; i++) {
      row.updatedAt = "2000-01-01T00:00:00.000Z"; // pretend the retry lease has expired
      await enrichLink(store, row.id);
    }
    expect(row.status).toBe("failed");
    expect(row.attempts).toBe(MAX_ATTEMPTS);
    expect(row.lastError).toContain("network down");
    row.updatedAt = "2000-01-01T00:00:00.000Z";
    await enrichLink(store, row.id); // failed rows are left alone
    expect(row.attempts).toBe(MAX_ATTEMPTS);
  });
});
