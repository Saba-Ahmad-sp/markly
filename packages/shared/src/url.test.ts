import { describe, expect, it } from "vitest";
import { extractLinks, normalizeLink, toUrl } from "./url";

describe("toUrl", () => {
  it("adds https to bare domains", () => {
    expect(toUrl("youtu.be/dQw4w9WgXcQ")?.toString()).toBe("https://youtu.be/dQw4w9WgXcQ");
  });
  it("rejects non-web schemes and plain words", () => {
    expect(toUrl("javascript:alert(1)")).toBeNull();
    expect(toUrl("ftp://example.com/a")).toBeNull();
    expect(toUrl("hello")).toBeNull();
    expect(toUrl("http://localhost/x")).toBeNull();
  });
});

describe("normalizeLink", () => {
  it("collapses every YouTube URL form to one dedupe key", () => {
    const forms = [
      "https://www.youtube.com/watch?v=dQw4w9WgXcQ&si=abc&feature=share",
      "https://youtu.be/dQw4w9WgXcQ?si=xyz",
      "https://m.youtube.com/watch?v=dQw4w9WgXcQ",
      "https://music.youtube.com/watch?v=dQw4w9WgXcQ&list=RD",
      "https://www.youtube.com/embed/dQw4w9WgXcQ",
      "youtube.com/live/dQw4w9WgXcQ",
    ];
    const keys = new Set(forms.map((f) => normalizeLink(f)?.dedupeKey));
    expect([...keys]).toEqual(["yt:dQw4w9WgXcQ"]);
  });

  it("keeps Shorts as Shorts", () => {
    const link = normalizeLink("https://youtube.com/shorts/abcdefghijk?feature=share");
    expect(link?.normalizedUrl).toBe("https://www.youtube.com/shorts/abcdefghijk");
    expect(link?.youtube?.kind).toBe("short");
    expect(link?.dedupeKey).toBe("yt:abcdefghijk");
  });

  it("strips tracking params, hash, www and trailing slash; sorts the rest", () => {
    const link = normalizeLink("http://www.Example.com/post/?utm_source=x&b=2&fbclid=1&a=1#section");
    expect(link?.normalizedUrl).toBe("https://example.com/post?a=1&b=2");
    expect(link?.platform).toBe("web");
  });

  it("maps twitter.com to x.com and drops s/t params", () => {
    const link = normalizeLink("https://twitter.com/user/status/123?s=20&t=abc");
    expect(link?.normalizedUrl).toBe("https://x.com/user/status/123");
    expect(link?.platform).toBe("x");
  });

  it("drops all Instagram query params", () => {
    const link = normalizeLink("https://www.instagram.com/reel/Cabc123/?igsh=MTc4&utm_source=ig");
    expect(link?.normalizedUrl).toBe("https://instagram.com/reel/Cabc123");
    expect(link?.platform).toBe("instagram");
  });

  it("keeps GitHub ref params", () => {
    expect(normalizeLink("https://github.com/a/b?ref=main")?.normalizedUrl).toBe("https://github.com/a/b?ref=main");
  });

  it("detects platforms", () => {
    expect(normalizeLink("https://vimeo.com/123")?.platform).toBe("vimeo");
    expect(normalizeLink("https://www.tiktok.com/@a/video/1")?.platform).toBe("tiktok");
    expect(normalizeLink("https://old.reddit.com/r/x/comments/1")?.normalizedUrl).toBe(
      "https://reddit.com/r/x/comments/1",
    );
  });
});

describe("extractLinks", () => {
  it("finds links inside messy WhatsApp-style text", () => {
    const text =
      "check this 👉 https://youtu.be/dQw4w9WgXcQ?si=1, and (also https://example.com/a)! dup: https://www.youtube.com/watch?v=dQw4w9WgXcQ";
    const links = extractLinks({ text });
    expect(links.map((l) => l.normalizedUrl)).toEqual([
      "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
      "https://example.com/a",
    ]);
  });

  it("finds bare youtu.be and www links", () => {
    const links = extractLinks({ text: "youtu.be/abcdefghijk www.site.org/page." });
    expect(links.map((l) => l.normalizedUrl)).toEqual([
      "https://www.youtube.com/watch?v=abcdefghijk",
      "https://site.org/page",
    ]);
  });

  it("reads hrefs from pasted HTML and uri-lists", () => {
    const links = extractLinks({
      html: '<a href="https://a.com/x?utm_medium=e&amp;k=1">A</a>',
      uriList: "# comment\nhttps://b.com/y",
    });
    expect(links.map((l) => l.normalizedUrl)).toEqual(["https://b.com/y", "https://a.com/x?k=1"]);
  });

  it("returns nothing for text without links", () => {
    expect(extractLinks({ text: "just a note, nothing here" })).toEqual([]);
  });
});
