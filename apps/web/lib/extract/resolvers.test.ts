import { readFileSync } from "node:fs";
import path from "node:path";
import { normalizeLink } from "@markly/shared";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("./safe-fetch", () => ({ safeFetch: vi.fn(), safeFetchJson: vi.fn() }));
const { safeFetch, safeFetchJson } = await import("./safe-fetch");
const { resolveYouTube } = await import("./resolvers/youtube");
const { resolveWeb } = await import("./resolvers/web");

const json = vi.mocked(safeFetchJson);
const page = vi.mocked(safeFetch);
const fixture = (name: string) => readFileSync(path.join(__dirname, "__fixtures__", name), "utf8");

beforeEach(() => {
  json.mockReset();
  page.mockReset();
});
afterEach(() => {
  delete process.env.YOUTUBE_API_KEY;
});

describe("resolveYouTube", () => {
  const ref = normalizeLink("https://youtu.be/dQw4w9WgXcQ?t=42")?.youtube;

  it("uses oEmbed for title and channel without an API key", async () => {
    json.mockResolvedValueOnce({
      title: "Never Gonna Give You Up",
      author_name: "Rick Astley",
      author_url: "https://yt/@rick",
    });
    const meta = await resolveYouTube(ref as NonNullable<typeof ref>);
    expect(meta).toMatchObject({ title: "Never Gonna Give You Up", channelName: "Rick Astley", mediaKind: "video" });
    expect(meta.durationSeconds).toBeNull();
    expect(json).toHaveBeenCalledTimes(1);
    expect(String(json.mock.calls[0]?.[0])).toContain("youtube.com/oembed");
  });

  it("adds duration and publish date from the Data API when a key is set", async () => {
    process.env.YOUTUBE_API_KEY = "test-key";
    json.mockImplementation(async (url: string) =>
      url.includes("googleapis")
        ? {
            items: [
              {
                snippet: { title: "API title", channelTitle: "Chan", publishedAt: "2009-10-25T06:57:33Z" },
                contentDetails: { duration: "PT3M33S" },
              },
            ],
          }
        : { title: "oEmbed title", author_name: "Chan" },
    );
    const meta = await resolveYouTube(ref as NonNullable<typeof ref>);
    expect(meta).toMatchObject({ title: "API title", durationSeconds: 213, publishedAt: "2009-10-25T06:57:33Z" });
  });

  it("still returns image candidates when YouTube's APIs fail (private or deleted video)", async () => {
    json.mockRejectedValue(new Error("404"));
    const meta = await resolveYouTube(ref as NonNullable<typeof ref>);
    expect(meta.title).toBeNull();
    expect(meta.images.length).toBeGreaterThan(0);
  });
});

describe("resolveWeb", () => {
  it("uses Vimeo's oEmbed thumbnail", async () => {
    json.mockResolvedValueOnce({
      title: "A film",
      author_name: "Studio",
      thumbnail_url: "https://i.vimeocdn.com/x.jpg",
      duration: 61,
    });
    const meta = await resolveWeb(
      normalizeLink("https://vimeo.com/123") as NonNullable<ReturnType<typeof normalizeLink>>,
    );
    expect(meta).toMatchObject({
      title: "A film",
      durationSeconds: 61,
      images: [{ url: "https://i.vimeocdn.com/x.jpg" }],
    });
  });

  it("reads X posts through fxtwitter", async () => {
    json.mockResolvedValueOnce({
      tweet: {
        text: "hello   world",
        author: { name: "Ada", screen_name: "ada" },
        media: { photos: [{ url: "https://pbs.twimg.com/a.jpg" }] },
      },
    });
    const meta = await resolveWeb(
      normalizeLink("https://x.com/ada/status/123") as NonNullable<ReturnType<typeof normalizeLink>>,
    );
    expect(meta).toMatchObject({
      title: "hello world",
      channelName: "@ada",
      images: [{ url: "https://pbs.twimg.com/a.jpg" }],
    });
  });

  it("falls back to Open Graph when an oEmbed/fxtwitter call fails", async () => {
    json.mockRejectedValueOnce(new Error("down"));
    page.mockResolvedValueOnce({
      url: "https://x.com/ada/status/9",
      status: 200,
      contentType: "text/html",
      body: Buffer.from(fixture("article.html")),
    });
    const meta = await resolveWeb(
      normalizeLink("https://x.com/ada/status/9") as NonNullable<ReturnType<typeof normalizeLink>>,
    );
    expect(meta.title).toBe("How we cut our build time in half");
  });

  it("reads Open Graph for ordinary pages and marks Instagram reels as Shorts", async () => {
    page.mockResolvedValue({
      url: "https://www.instagram.com/reel/abc/",
      status: 200,
      contentType: "text/html",
      body: Buffer.from(fixture("article.html")),
    });
    const meta = await resolveWeb(
      normalizeLink("https://www.instagram.com/reel/abc/") as NonNullable<ReturnType<typeof normalizeLink>>,
    );
    expect(meta.mediaKind).toBe("short");
    expect(meta.images[0]?.url).toBe("https://www.instagram.com/images/cover.jpg");
  });
});
