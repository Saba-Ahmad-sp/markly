"use client";

import { ClipboardPaste, EyeOff, Search, X } from "lucide-react";
import { parseAsString, parseAsStringLiteral, useQueryStates } from "nuqs";
import { useEffect, useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Kbd } from "@/components/ui/kbd";
import { type Scope, scopeName } from "@/lib/client/scope";
import { cn } from "@/lib/utils";

export interface BoardFilter {
  type: "all" | "videos" | "shorts" | "other";
  q: string;
  watched: "any" | "hide";
}

const TYPES = ["all", "videos", "shorts", "other"] as const;
const TYPE_LABEL: Record<(typeof TYPES)[number], string> = {
  all: "All",
  videos: "Videos",
  shorts: "Shorts",
  other: "Other",
};

export function BoardHeader({
  scope,
  filter,
  count,
  onPaste,
}: {
  scope: Scope;
  filter: BoardFilter;
  count: number;
  onPaste: () => void;
}) {
  const [pending, startTransition] = useTransition();
  const [, setQuery] = useQueryStates(
    {
      type: parseAsStringLiteral(TYPES).withDefault("all"),
      q: parseAsString.withDefault(""),
      watched: parseAsStringLiteral(["any", "hide"] as const).withDefault("any"),
    },
    { shallow: false, startTransition, clearOnDefault: true },
  );
  const [search, setSearch] = useState(filter.q);

  useEffect(() => setSearch(filter.q), [filter.q]);
  useEffect(() => {
    if (search === filter.q) return;
    const t = window.setTimeout(() => void setQuery({ q: search.trim() || null }), 300);
    return () => window.clearTimeout(t);
  }, [search, filter.q, setQuery]);

  return (
    <header className="pt-5 pb-4 md:pt-8 md:pb-6">
      <div className="flex flex-wrap items-end gap-x-4 gap-y-3">
        <div className="min-w-0 flex-1">
          <h1 className="sr-only truncate font-condensed md:not-sr-only text-4xl leading-none font-bold tracking-tight md:block lg:text-5xl">
            {scopeName(scope)}
          </h1>
          <p className="mt-0 text-sm text-muted-foreground md:mt-2" aria-live="polite">
            {count === 0 ? "No links" : `${count}${count >= 40 ? "+" : ""} ${count === 1 ? "link" : "links"}`}
            {filter.q && ` matching “${filter.q}”`}
          </p>
        </div>
        <Button variant="outline" onClick={onPaste} className="hidden gap-2 md:inline-flex">
          <ClipboardPaste className="size-4" /> Paste link
          <Kbd className="ml-1 hidden lg:inline-flex">Ctrl V</Kbd>
        </Button>
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-2">
        <label className="relative flex min-w-0 flex-1 basis-56 items-center sm:max-w-sm">
          <Search className="pointer-events-none absolute left-3 size-4 text-muted-foreground" aria-hidden />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search titles, channels, notes"
            aria-label="Search links"
            className="h-10 w-full rounded-lg border border-input bg-card pr-9 pl-9 text-base outline-none placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring touch:h-11 md:text-sm"
          />
          {search && (
            <button
              type="button"
              aria-label="Clear search"
              onClick={() => setSearch("")}
              className="absolute right-1 flex size-8 items-center justify-center rounded-md text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring touch:size-10"
            >
              <X className="size-4" />
            </button>
          )}
        </label>

        {/* Not a <fieldset>: fieldsets never shrink below their content and would widen the phone layout. */}
        {/* biome-ignore lint/a11y/useSemanticElements: a <fieldset> cannot shrink below its content (it widened the phone layout) */}
        <div
          role="group"
          aria-label="Show"
          className="-mx-3 flex w-[calc(100%+1.5rem)] min-w-0 items-center gap-1.5 overflow-x-auto px-3 py-0.5 [scrollbar-width:none] sm:mx-0 sm:w-auto sm:px-0"
        >
          {TYPES.map((t) => {
            const active = filter.type === t;
            return (
              <button
                key={t}
                type="button"
                aria-pressed={active}
                onClick={() => void setQuery({ type: t === "all" ? null : t })}
                className={cn(
                  "h-9 shrink-0 rounded-full border px-3.5 text-sm font-medium outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring touch:h-11 touch:px-4",
                  active
                    ? "border-foreground bg-foreground text-background"
                    : "border-border bg-card text-muted-foreground can-hover:hover:text-foreground",
                )}
              >
                {TYPE_LABEL[t]}
              </button>
            );
          })}
          <button
            type="button"
            aria-pressed={filter.watched === "hide"}
            onClick={() => void setQuery({ watched: filter.watched === "hide" ? null : "hide" })}
            className={cn(
              "flex h-9 shrink-0 items-center gap-1.5 rounded-full border px-3.5 text-sm font-medium outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring touch:h-11",
              filter.watched === "hide"
                ? "border-foreground bg-foreground text-background"
                : "border-border bg-card text-muted-foreground can-hover:hover:text-foreground",
            )}
          >
            <EyeOff className="size-3.5" /> Hide watched
          </button>
        </div>
        {pending && <span className="text-xs text-muted-foreground">Updating…</span>}
      </div>
    </header>
  );
}
