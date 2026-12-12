"use client";

import { useEffect, useRef } from "react";

/**
 * Back button / swipe-back closes the top overlay (dialog, sheet, search, player) instead of leaving Markly.
 *
 * Opening an overlay pushes one history entry (same URL, existing Next.js state kept, plus a marker). Back pops
 * it and we close the overlay on top. Closing from the UI (X, Esc, outside tap) removes that entry again, so a
 * later Back isn't "dead". Overlays stack: Back closes the newest first.
 */
const KEY = "__marklyOverlay";
type Entry = { id: number; close: () => void };

const stack: Entry[] = [];
let seq = 0;
let skipPops = 0;
let afterPop: (() => void) | null = null;
let listening = false;

function onPopState() {
  if (skipPops > 0) {
    // This pop is one we caused while closing an overlay from the UI.
    skipPops--;
    const fn = afterPop;
    afterPop = null;
    fn?.();
    return;
  }
  stack.pop()?.close();
}

const ownsTopEntry = () => Boolean((window.history.state as Record<string, unknown> | null)?.[KEY]);

export function useBackToClose(open: boolean, close: () => void) {
  const closeRef = useRef(close);
  closeRef.current = close;

  useEffect(() => {
    if (!open) return;
    if (!listening) {
      window.addEventListener("popstate", onPopState);
      listening = true;
    }
    const entry: Entry = { id: ++seq, close: () => closeRef.current() };
    stack.push(entry);
    window.history.pushState({ ...(window.history.state ?? {}), [KEY]: entry.id }, "");
    return () => {
      const i = stack.indexOf(entry);
      if (i === -1) return; // closed by Back: its history entry is already gone
      stack.splice(i, 1);
      if (ownsTopEntry()) {
        skipPops++;
        window.history.back();
      }
    };
  }, [open]);
}

/**
 * Run `fn` (usually a navigation) after the overlay that's closing has removed its history entry, so the
 * Back stack stays clean: Back from the new page returns to the page the overlay was opened on.
 * Call it, then close the overlay.
 */
export function afterOverlayCloses(fn: () => void) {
  if (ownsTopEntry()) afterPop = fn;
  else fn();
}
