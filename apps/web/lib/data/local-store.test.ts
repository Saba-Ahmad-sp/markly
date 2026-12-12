import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { LocalRepo } from "./local-store";

let dir = "";
beforeEach(() => {
  dir = mkdtempSync(path.join(tmpdir(), "markly-test-"));
  process.env.MARKLY_DATA_DIR = dir;
});
afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
  delete process.env.MARKLY_DATA_DIR;
});

const row = (n: number) => ({
  collectionId: null,
  url: `https://youtu.be/vid${String(n).padStart(8, "0")}`,
  normalizedUrl: `https://www.youtube.com/watch?v=vid${String(n).padStart(8, "0")}`,
  platform: "youtube" as const,
  mediaKind: "video" as const,
  videoId: `vid${String(n).padStart(8, "0")}`,
  startSeconds: null,
});

describe("LocalRepo", () => {
  it("starts empty when there is no data file yet", async () => {
    expect(await new LocalRepo("u1").counts()).toEqual({ all: 0, inbox: 0 });
  });

  it("refuses to treat a corrupt data file as empty (so it can never be overwritten)", async () => {
    writeFileSync(path.join(dir, "db.json"), "{ not json");
    await expect(new LocalRepo("u1").counts()).rejects.toThrow();
  });

  it("keeps each user's links and collections separate", async () => {
    const a = new LocalRepo("user-a");
    const b = new LocalRepo("user-b");
    const [link] = await a.insertLinks([row(1)]);
    const col = await a.createCollection("Private", null);
    expect(await b.getLinks([link?.id as string])).toEqual([]);
    expect(await b.getCollection(col.id)).toBeNull();
    await b.deleteLinks([link?.id as string]);
    expect(await a.getLinks([link?.id as string])).toHaveLength(1);
    await expect(b.updateLinks([link?.id as string], { collectionId: col.id })).rejects.toThrow(/no longer exists/);
  });

  it("skips duplicates by URL and by YouTube id, and keeps pasted order", async () => {
    const repo = new LocalRepo("u1");
    const first = await repo.insertLinks([row(1), row(2)]);
    const again = await repo.insertLinks([{ ...row(1), url: "https://www.youtube.com/shorts/vid00000001" }]);
    expect(first).toHaveLength(2);
    expect(again).toHaveLength(0);
    const page = await repo.listLinks({ collection: "all", type: "all", q: "", watched: "any", limit: 10 });
    expect(page.items.map((i) => i.videoId)).toEqual(["vid00000001", "vid00000002"]);
  });

  it("pages with a cursor and loads the page around an anchored link", async () => {
    const repo = new LocalRepo("u1");
    await repo.insertLinks(Array.from({ length: 12 }, (_, i) => row(i)));
    const q = { collection: "all" as const, type: "all" as const, q: "", watched: "any" as const, limit: 5 };
    const p1 = await repo.listLinks(q);
    const p2 = await repo.listLinks({ ...q, cursor: p1.nextCursor });
    expect(new Set([...p1.items, ...p2.items].map((i) => i.id)).size).toBe(10);
    const target = p2.items[3];
    const anchored = await repo.listLinks({ ...q, anchorId: target?.id });
    expect(anchored.items.some((i) => i.id === target?.id)).toBe(true);
    expect(anchored.hasNewer).toBe(true);
  });
});

describe("claim lease", () => {
  it("lets only one run claim a link until the lease expires", async () => {
    const { LocalEnrichStore } = await import("./local-store");
    const repo = new LocalRepo("u1");
    const [l] = await repo.insertLinks([row(42)]);
    const store = new LocalEnrichStore();
    expect(await store.claimLink(l?.id as string)).not.toBeNull();
    expect(await store.claimLink(l?.id as string)).toBeNull(); // still leased
  });
});
