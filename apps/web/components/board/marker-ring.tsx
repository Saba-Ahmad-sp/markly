"use client";

import { useEffect, useState } from "react";

/**
 * Hand-drawn yellow grease-pencil loop around a card: the duplicate highlight (PLAN.md §8a).
 * Drawn once, fades after ~2.6s. Reduced motion shows it without the drawing.
 */
export function MarkerRing({ linkId, onDone }: { linkId: string; onDone: () => void }) {
  const [box, setBox] = useState<DOMRect | null>(null);

  useEffect(() => {
    // Re-find the card every frame: re-packing columns can replace its DOM node.
    let frame = 0;
    const update = () => {
      const el = document.querySelector<HTMLElement>(`[data-link-id="${CSS.escape(linkId)}"]`);
      const rect = el?.getBoundingClientRect();
      setBox((prev) =>
        rect && rect.width > 0
          ? prev &&
            prev.left === rect.left &&
            prev.top === rect.top &&
            prev.width === rect.width &&
            prev.height === rect.height
            ? prev
            : rect
          : null,
      );
      frame = requestAnimationFrame(update);
    };
    update();
    const timer = window.setTimeout(onDone, 2700);
    return () => {
      cancelAnimationFrame(frame);
      window.clearTimeout(timer);
    };
  }, [linkId, onDone]);

  if (!box) return null;
  const pad = 14;
  const w = box.width + pad * 2;
  const h = box.height + pad * 2;
  const rx = w / 2 - 4;
  const ry = h / 2 - 4;
  let d = "";
  for (let i = 0; i <= 46; i++) {
    const t = -0.35 + (i / 40) * Math.PI * 2;
    const wob = 1 + 0.03 * Math.sin(t * 2 + 0.6);
    const x = w / 2 + rx * wob * Math.cos(t);
    const y = h / 2 + ry * wob * Math.sin(t) + (i > 40 ? (i - 40) * 1.5 : 0);
    d += `${i ? "L" : "M"}${x.toFixed(1)} ${y.toFixed(1)}`;
  }
  const len = Math.round(Math.PI * (rx + ry) * 1.25);

  return (
    <svg
      aria-hidden
      className="marker-ring pointer-events-none fixed z-40 overflow-visible"
      style={{ left: box.left - pad, top: box.top - pad, width: w, height: h, ["--marker-len" as string]: len }}
    >
      <path d={d} fill="none" stroke="var(--marker)" strokeWidth={5} strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
