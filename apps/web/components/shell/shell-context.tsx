"use client";

import type { CollectionDTO } from "@markly/shared";
import { createContext, useContext, useRef } from "react";

export interface ShellValue {
  collections: CollectionDTO[];
  counts: { all: number; inbox: number };
  mode: "local" | "supabase";
  email: string | null;
  name: string | null;
  avatarUrl: string | null;
  /** Collection the pointer is over in the sidebar (Ctrl V there saves into it). */
  hovered: React.RefObject<string | null>;
}

const ShellContext = createContext<ShellValue | null>(null);

export function ShellProvider({ value, children }: { value: Omit<ShellValue, "hovered">; children: React.ReactNode }) {
  const hovered = useRef<string | null>(null);
  return <ShellContext.Provider value={{ ...value, hovered }}>{children}</ShellContext.Provider>;
}

export function useShell(): ShellValue {
  const ctx = useContext(ShellContext);
  if (!ctx) throw new Error("useShell must be used inside <ShellProvider>");
  return ctx;
}
