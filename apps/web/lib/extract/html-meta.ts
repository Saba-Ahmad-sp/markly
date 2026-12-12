import * as cheerio from "cheerio";

export interface PageMeta {
  title: string | null;
  description: string | null;
  siteName: string | null;
  image: string | null;
  favicon: string | null;
  author: string | null;
}

function abs(value: string | undefined | null, base: string): string | null {
  if (!value) return null;
  try {
    const url = new URL(value.trim(), base);
    return url.protocol === "http:" || url.protocol === "https:" ? url.toString() : null;
  } catch {
    return null;
  }
}

function clean(value: string | undefined | null, max = 300): string | null {
  if (!value) return null;
  const text = value.replace(/\s+/g, " ").trim();
  return text ? text.slice(0, max) : null;
}

function jsonLdImage(node: unknown): string | null {
  if (!node || typeof node !== "object") return null;
  const n = node as Record<string, unknown>;
  const img = n.image ?? n.thumbnailUrl;
  if (typeof img === "string") return img;
  if (Array.isArray(img)) return typeof img[0] === "string" ? img[0] : jsonLdImage({ image: img[0] });
  if (img && typeof img === "object") {
    const url = (img as Record<string, unknown>).url;
    if (typeof url === "string") return url;
  }
  if (Array.isArray(n["@graph"])) {
    for (const g of n["@graph"]) {
      const found = jsonLdImage(g);
      if (found) return found;
    }
  }
  return null;
}

/** Reads Open Graph, Twitter card, JSON-LD and <head> tags. Never renders the HTML. */
export function parsePageMeta(html: string, baseUrl: string): PageMeta {
  const $ = cheerio.load(html);
  const meta = (...keys: string[]) => {
    for (const key of keys) {
      const v = $(`meta[property="${key}"]`).attr("content") ?? $(`meta[name="${key}"]`).attr("content");
      if (v?.trim()) return v;
    }
    return null;
  };

  let ldImage: string | null = null;
  $('script[type="application/ld+json"]').each((_, el) => {
    if (ldImage) return;
    try {
      ldImage = jsonLdImage(JSON.parse($(el).text()));
    } catch {
      /* ignore broken JSON-LD */
    }
  });

  const icons = $('link[rel~="icon"], link[rel="apple-touch-icon"]')
    .toArray()
    .map((el) => ({
      href: $(el).attr("href"),
      size: Number(($(el).attr("sizes") ?? "0").split("x")[0]) || 0,
    }))
    .sort((a, b) => b.size - a.size);

  return {
    title: clean(meta("og:title", "twitter:title") ?? $("title").first().text(), 200),
    description: clean(meta("og:description", "twitter:description", "description"), 500),
    siteName: clean(meta("og:site_name", "application-name"), 80),
    image: abs(meta("og:image:secure_url", "og:image", "twitter:image", "twitter:image:src") ?? ldImage, baseUrl),
    favicon: abs(icons[0]?.href ?? "/favicon.ico", baseUrl),
    author: clean(meta("author", "article:author", "twitter:creator"), 80),
  };
}
