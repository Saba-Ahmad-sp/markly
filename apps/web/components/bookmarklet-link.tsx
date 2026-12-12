"use client";

import { BrandMark } from "@/components/brand";

/** React blocks `javascript:` hrefs, so the bookmarklet URL is set on the element directly. */
export function BookmarkletLink({ href }: { href: string }) {
  return (
    // biome-ignore lint/a11y/useValidAnchor: the real javascript: href is set on mount (React blocks it); the link is meant to be dragged
    <a
      ref={(el) => {
        if (el) el.setAttribute("href", href);
      }}
      href="#bookmarklet"
      onClick={(e) => e.preventDefault()}
      className="inline-flex h-11 cursor-grab items-center gap-2 rounded-lg bg-primary px-4 font-semibold text-primary-foreground shadow-sm active:cursor-grabbing"
    >
      <BrandMark className="size-5" /> Save to Markly
    </a>
  );
}
