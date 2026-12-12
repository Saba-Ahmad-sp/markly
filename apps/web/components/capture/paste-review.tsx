"use client";

import type { NormalizedLink } from "@markly/shared";
import { useMemo, useState } from "react";
import { PlatformGlyph } from "@/components/board/platform-glyph";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { useIsPhone } from "@/hooks/use-media-query";

export interface ReviewItem {
  link: NormalizedLink;
  /** Set when this link already exists: where it lives. */
  existing: { linkId: string; collectionName: string | null; href: string } | null;
}

/** Shown when a paste contains 2+ links (PLAN.md §8a). Enter confirms. */
export function PasteReview({
  items,
  targetName,
  onConfirm,
  onGoTo,
  onClose,
}: {
  items: ReviewItem[] | null;
  targetName: string;
  onConfirm: (urls: string[]) => void;
  onGoTo: (href: string) => void;
  onClose: () => void;
}) {
  const phone = useIsPhone();
  const [unchecked, setUnchecked] = useState<Set<string>>(new Set());
  const fresh = useMemo(() => (items ?? []).filter((i) => !i.existing), [items]);
  const dupes = (items ?? []).length - fresh.length;
  const chosen = fresh.filter((i) => !unchecked.has(i.link.dedupeKey));

  if (!items) return null;
  const heading =
    chosen.length === 0
      ? "Nothing new to save"
      : `Save ${chosen.length === 1 ? "1 link" : `${chosen.length} links`} to ${targetName}`;
  const summary =
    dupes > 0 ? `${dupes === 1 ? "1 link is" : `${dupes} links are`} already saved.` : "Untick any you don't want.";

  const list = (
    <ul className="max-h-[50dvh] divide-y divide-border overflow-y-auto rounded-lg border border-border">
      {items.map(({ link, existing }) => {
        const checked = !existing && !unchecked.has(link.dedupeKey);
        const label = (
          <>
            <PlatformGlyph platform={link.platform} className="size-4 shrink-0 text-muted-foreground" />
            <span className="min-w-0 flex-1 truncate text-sm">
              {link.normalizedUrl.replace(/^https:\/\/(www\.)?/, "")}
            </span>
          </>
        );
        return (
          <li key={link.dedupeKey} className="flex min-h-11 items-center gap-3 px-3">
            {existing ? (
              <>
                <span className="size-4 shrink-0" />
                {label}
                <button
                  type="button"
                  className="min-h-11 shrink-0 rounded-md px-2 text-xs font-semibold text-foreground underline decoration-foreground decoration-2 underline-offset-2 outline-none focus-visible:ring-2 focus-visible:ring-ring can-hover:min-h-8"
                  onClick={() => onGoTo(existing.href)}
                >
                  In {existing.collectionName ?? "Inbox"} · Go to
                </button>
              </>
            ) : (
              // The whole row is the tap target (44px), not just the small box.
              <label className="flex min-h-11 flex-1 cursor-pointer items-center gap-3 py-2">
                <input
                  type="checkbox"
                  checked={checked}
                  className="size-4 shrink-0 accent-marker touch:size-5"
                  onChange={() =>
                    setUnchecked((prev) => {
                      const next = new Set(prev);
                      if (next.has(link.dedupeKey)) next.delete(link.dedupeKey);
                      else next.add(link.dedupeKey);
                      return next;
                    })
                  }
                />
                {label}
              </label>
            )}
          </li>
        );
      })}
    </ul>
  );

  const actions = (
    <>
      <Button variant="ghost" onClick={onClose}>
        Cancel
      </Button>
      <Button disabled={chosen.length === 0} onClick={() => onConfirm(chosen.map((i) => i.link.url))} autoFocus>
        {chosen.length === 0 ? "Nothing to save" : `Save ${chosen.length === 1 ? "link" : `${chosen.length} links`}`}
      </Button>
    </>
  );

  if (phone) {
    return (
      <Sheet open onOpenChange={(o) => !o && onClose()}>
        <SheetContent side="bottom" className="pb-safe max-h-[90dvh] rounded-t-xl">
          <SheetHeader className="pr-12">
            <SheetTitle className="font-condensed text-xl">{heading}</SheetTitle>
            <SheetDescription>{summary}</SheetDescription>
          </SheetHeader>
          <div className="px-4">{list}</div>
          <SheetFooter className="flex-row justify-end">{actions}</SheetFooter>
        </SheetContent>
      </Sheet>
    );
  }
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader className="pr-8">
          <DialogTitle className="font-condensed text-xl">{heading}</DialogTitle>
          <DialogDescription>{summary}</DialogDescription>
        </DialogHeader>
        {list}
        <DialogFooter>{actions}</DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
