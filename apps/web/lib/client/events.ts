"use client";

/**
 * Tiny typed event bus between the shell (sidebar, command bar, paste button) and the board.
 * Window events keep these components decoupled without a global store.
 */
export interface MarklyEvents {
  /** Save these raw URLs; collectionId undefined = "where the user is". */
  "markly:save": { urls: string[]; collectionId?: string | null; pickCollection?: boolean };
  /** Open the "paste a link" fallback field (touch devices, denied clipboard). */
  "markly:paste-field": Record<string, never>;
  /** Links moved elsewhere by a drop on the sidebar. */
  "markly:moved": { ids: string[]; collectionId: string | null };
}

export function emit<K extends keyof MarklyEvents>(name: K, detail: MarklyEvents[K]) {
  window.dispatchEvent(new CustomEvent(name, { detail }));
}

export function on<K extends keyof MarklyEvents>(name: K, handler: (detail: MarklyEvents[K]) => void) {
  const listener = (e: Event) => handler((e as CustomEvent<MarklyEvents[K]>).detail);
  window.addEventListener(name, listener);
  return () => window.removeEventListener(name, listener);
}

/** Drag-and-drop payload type for cards dragged onto sidebar collections. */
export const CARD_DRAG_TYPE = "application/x-markly-links";

export function isTypingTarget(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  if (!el) return false;
  const tag = el.tagName;
  return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || el.isContentEditable;
}

/** True while a dialog/sheet is open (closing ones, mid-animation, don't count). */
export function isDialogOpen(): boolean {
  return document.querySelector('[role="dialog"][data-open]:not([data-ending-style])') !== null;
}
