import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { parsePageMeta } from "./html-meta";

const fixture = (name: string) => readFileSync(path.join(__dirname, "__fixtures__", name), "utf8");

describe("parsePageMeta", () => {
  it("reads Open Graph tags, resolves relative URLs and picks the largest icon", () => {
    const meta = parsePageMeta(fixture("article.html"), "https://example.com/blog/post");
    expect(meta).toEqual({
      title: "How we cut our build time in half",
      description: "A story about caches.",
      siteName: "Example Engineering",
      image: "https://example.com/images/cover.jpg",
      favicon: "https://example.com/favicon-64.png",
      author: "Sam Rivera",
    });
  });

  it("falls back to JSON-LD images (including @graph) and <title>, ignoring broken JSON", () => {
    const meta = parsePageMeta(fixture("jsonld.html"), "https://cook.test/soup");
    expect(meta.image).toBe("https://cdn.cook.test/soup.jpg");
    expect(meta.title).toBe("Recipe: lentil soup");
    expect(meta.favicon).toBe("https://cook.test/favicon.ico");
  });

  it("drops non-web image URLs", () => {
    const meta = parsePageMeta('<meta property="og:image" content="javascript:alert(1)">', "https://a.test");
    expect(meta.image).toBeNull();
  });
});
