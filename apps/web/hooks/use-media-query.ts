"use client";

import { useSyncExternalStore } from "react";

export function useMediaQuery(query: string, serverFallback = false): boolean {
  return useSyncExternalStore(
    (onChange) => {
      const mql = window.matchMedia(query);
      mql.addEventListener("change", onChange);
      return () => mql.removeEventListener("change", onChange);
    },
    () => window.matchMedia(query).matches,
    () => serverFallback,
  );
}

/** Phones: below Tailwind's `md` breakpoint (768px). */
export const useIsPhone = () => useMediaQuery("(max-width: 767px)");
/** Precise pointer that can hover (mouse/trackpad). */
export const useCanHover = () => useMediaQuery("(hover: hover) and (pointer: fine)", true);
