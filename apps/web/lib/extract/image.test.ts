import { normalizeLink } from "@markly/shared";
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { processImage } from "./image";
import { youTubeImageCandidates } from "./resolvers/youtube";

const solid = (width: number, height: number) =>
  sharp({ create: { width, height, channels: 3, background: { r: 30, g: 90, b: 160 } } })
    .png()
    .toBuffer();

describe("processImage", () => {
  it("resizes to 800px WebP and reports the dominant colour", async () => {
    const out = await processImage(await solid(1280, 720));
    expect(out.width).toBe(800);
    expect(out.height).toBe(450);
    expect(out.dominantColor).toMatch(/^#[0-9a-f]{6}$/);
    expect((await sharp(out.buffer).metadata()).format).toBe("webp");
  });

  it("centre-crops a letterboxed Shorts cover to 9:16", async () => {
    const out = await processImage(await solid(480, 360), { cropTo: { w: 9, h: 16 } });
    expect(out.width / out.height).toBeCloseTo(9 / 16, 1);
    expect(out.height).toBe(360); // never enlarged
  });

  it("trims black letterbox bars before cropping to 9:16", async () => {
    // 480x360 black frame with a 480x270 coloured picture in the middle (a letterboxed 16:9 cover)
    const picture = await sharp({
      create: { width: 480, height: 270, channels: 3, background: { r: 200, g: 120, b: 40 } },
    })
      .png()
      .toBuffer();
    const boxed = await sharp({ create: { width: 480, height: 360, channels: 3, background: { r: 0, g: 0, b: 0 } } })
      .composite([{ input: picture, top: 45, left: 0 }])
      .png()
      .toBuffer();
    const out = await processImage(boxed, { cropTo: { w: 9, h: 16 } });
    expect(out.height).toBe(270); // bars gone, so the crop height is the picture height
    const { dominant } = await sharp(out.buffer).stats();
    expect(dominant.r).toBeGreaterThan(150); // no black at the top
  });

  it("does not enlarge small images", async () => {
    const out = await processImage(await solid(320, 180));
    expect(out.width).toBe(320);
  });
});

describe("youTubeImageCandidates", () => {
  it("prefers maxres then hq for videos", () => {
    const ref = normalizeLink("https://youtu.be/dQw4w9WgXcQ")?.youtube;
    expect(ref && youTubeImageCandidates(ref).map((c) => c.url.split("/").pop())).toEqual([
      "maxresdefault.jpg",
      "hqdefault.jpg",
    ]);
  });

  it("tries a portrait oar2 cover for Shorts, then crops hqdefault to 9:16", () => {
    const ref = normalizeLink("https://www.youtube.com/shorts/dQw4w9WgXcQ")?.youtube;
    const c = ref ? youTubeImageCandidates(ref) : [];
    expect(c[0]).toMatchObject({ requirePortrait: true });
    expect(c[0]?.url).toContain("oar2.jpg");
    expect(c[1]).toMatchObject({ cropTo: { w: 9, h: 16 } });
  });
});
