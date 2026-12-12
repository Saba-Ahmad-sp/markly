"use client";

import { useLayoutEffect, useState } from "react";
import { columnCount, gapFor } from "./masonry";

/** Measures the grid container and returns the column layout (re-measures on resize). */
export function useColumns(ref: React.RefObject<HTMLElement | null>) {
  const [layout, setLayout] = useState<{ columns: number; width: number; gap: number } | null>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => {
      const width = el.clientWidth;
      const gap = gapFor(width);
      const columns = columnCount(width);
      const colWidth = (width - gap * (columns - 1)) / columns;
      setLayout((prev) =>
        prev && prev.columns === columns && Math.abs(prev.width - colWidth) < 1 && prev.gap === gap
          ? prev
          : { columns, width: colWidth, gap },
      );
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [ref]);
  return layout;
}
