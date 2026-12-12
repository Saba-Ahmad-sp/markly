import type { LinkDTO } from "@markly/shared";

/** Columns from container width, never the device (PLAN.md §9a). */
export function columnCount(width: number): number {
  return Math.min(7, Math.max(2, Math.floor(width / 220)));
}

export function gapFor(width: number): number {
  return width < 640 ? 8 : 12;
}

/** Height-to-width ratio of a card's frame, known before the image loads (no layout shift). */
export function frameRatio(
  link: Pick<LinkDTO, "thumbWidth" | "thumbHeight" | "mediaKind" | "thumbnailUrl" | "status">,
): number {
  if (link.thumbWidth && link.thumbHeight) return link.thumbHeight / link.thumbWidth;
  if (link.mediaKind === "short") return 16 / 9;
  if (link.mediaKind === "video" || link.mediaKind === "live") return 9 / 16;
  return 3 / 4; // pages and text cards
}

/** Caption block under the frame (Shorts overlay their title, so they have none). */
export function captionHeight(link: Pick<LinkDTO, "mediaKind" | "thumbnailUrl" | "status">): number {
  const textOnly = !link.thumbnailUrl && link.status !== "pending";
  if (textOnly) return 0; // the text card carries its own title
  return link.mediaKind === "short" && link.thumbnailUrl ? 0 : 62;
}

/**
 * Deterministic shortest-column-first packing. Items keep reading order (left to right,
 * newest first) as far as heights allow. Pure, so the same input always gives the same layout.
 */
export function packColumns<T extends LinkDTO>(items: T[], columns: number, columnWidth: number, gap: number): T[][] {
  const cols: T[][] = Array.from({ length: columns }, () => []);
  const heights = new Array<number>(columns).fill(0);
  for (const item of items) {
    let target = 0;
    for (let i = 1; i < columns; i++) if ((heights[i] ?? 0) < (heights[target] ?? 0) - 1) target = i;
    cols[target]?.push(item);
    heights[target] = (heights[target] ?? 0) + frameRatio(item) * columnWidth + captionHeight(item) + gap;
  }
  return cols;
}
