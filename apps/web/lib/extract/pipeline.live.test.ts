/**
 * Hits the real internet. Skipped unless LIVE=1:
 *   LIVE=1 pnpm vitest run lib/extract/pipeline.live.test.ts
 */
import { describe, expect, it } from "vitest";
import { pickImage, resolveMeta } from "./enrich";

describe.skipIf(!process.env.LIVE)("live metadata pipeline", () => {
  it("resolves a YouTube video with a 16:9 thumbnail", async () => {
    const meta = await resolveMeta({ url: "https://youtu.be/dQw4w9WgXcQ?si=test" });
    expect(meta.title).toMatch(/Never Gonna Give You Up/i);
    expect(meta.channelName).toBeTruthy();
    const img = await pickImage(meta.images);
    expect(img?.width).toBe(800);
    expect(img && img.width / img.height).toBeCloseTo(16 / 9, 1);
  }, 30_000);

  it("resolves a YouTube Short with a portrait thumbnail", async () => {
    const meta = await resolveMeta({ url: "https://www.youtube.com/shorts/aqz-KE-bpKQ" });
    expect(meta.mediaKind).toBe("short");
    const img = await pickImage(meta.images);
    expect(img).not.toBeNull();
    expect(img && img.height > img.width).toBe(true);
  }, 30_000);

  it("resolves a normal web page through Open Graph", async () => {
    const meta = await resolveMeta({ url: "https://github.com/vercel/next.js" });
    expect(meta.title).toBeTruthy();
    expect(meta.images[0]?.url).toMatch(/^https:/);
  }, 30_000);
});
