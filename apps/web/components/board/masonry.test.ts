import type { LinkDTO } from "@markly/shared";
import { describe, expect, it } from "vitest";
import { columnCount, frameRatio, packColumns } from "./masonry";

const card = (id: string, kind: LinkDTO["mediaKind"], w?: number, h?: number) =>
  ({
    id,
    mediaKind: kind,
    thumbWidth: w ?? null,
    thumbHeight: h ?? null,
    thumbnailUrl: null,
    status: "ready",
  }) as LinkDTO;

describe("columnCount", () => {
  it("uses 2 columns on phones and up to 7 on wide screens", () => {
    expect(columnCount(360)).toBe(2);
    expect(columnCount(820)).toBe(3);
    expect(columnCount(1100)).toBe(5);
    expect(columnCount(2400)).toBe(7);
  });
});

describe("frameRatio", () => {
  it("prefers real dimensions, then falls back by media kind", () => {
    expect(frameRatio(card("a", "video", 800, 450))).toBeCloseTo(0.5625);
    expect(frameRatio(card("b", "short"))).toBeCloseTo(16 / 9);
    expect(frameRatio(card("c", "page"))).toBeCloseTo(0.75);
  });
});

describe("packColumns", () => {
  it("places items left to right first, then into the shortest column", () => {
    const items = [card("1", "video"), card("2", "short"), card("3", "video"), card("4", "video")];
    const cols = packColumns(items, 3, 200, 12);
    expect(cols.map((c) => c.map((i) => i.id))).toEqual([["1", "4"], ["2"], ["3"]]);
  });

  it("is deterministic and keeps every item exactly once", () => {
    const items = Array.from({ length: 30 }, (_, i) => card(String(i), i % 3 ? "video" : "short"));
    const a = packColumns(items, 4, 220, 12);
    const b = packColumns(items, 4, 220, 12);
    expect(a).toEqual(b);
    expect(a.flat()).toHaveLength(30);
  });
});
