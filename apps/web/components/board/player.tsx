"use client";

import { type LinkDTO, youTubeEmbedUrl } from "@markly/shared";
import { ChevronLeft, ChevronRight, ExternalLink, Eye, EyeOff, X } from "lucide-react";
import { useEffect, useRef } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { useIsPhone } from "@/hooks/use-media-query";
import { cn } from "@/lib/utils";

/**
 * In-app player (PLAN.md §8b): youtube-nocookie iframe loaded only when opened,
 * starts at the saved timestamp. ← → / swipe for next/previous, W watched, O open on YouTube.
 */
export function Player({
  link,
  hasPrev,
  hasNext,
  onPrev,
  onNext,
  onClose,
  onToggleWatched,
}: {
  link: LinkDTO | null;
  hasPrev: boolean;
  hasNext: boolean;
  onPrev: () => void;
  onNext: () => void;
  onClose: () => void;
  onToggleWatched: (link: LinkDTO) => void;
}) {
  const phone = useIsPhone();
  const touchStart = useRef<{ x: number; y: number } | null>(null);
  const isShort = link?.mediaKind === "short";

  useEffect(() => {
    if (!link) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "ArrowRight" && hasNext) onNext();
      else if (e.key === "ArrowLeft" && hasPrev) onPrev();
      else if (e.key.toLowerCase() === "w") onToggleWatched(link);
      else if (e.key.toLowerCase() === "o") window.open(link.url, "_blank", "noopener");
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [link, hasNext, hasPrev, onNext, onPrev, onToggleWatched]);

  if (!link?.videoId) return null;

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        showCloseButton={false}
        className={cn(
          "grid-cols-[minmax(0,1fr)] gap-0 overflow-hidden border-0 bg-black p-0 text-white ring-0",
          phone
            ? "top-0 left-0 h-dvh max-w-full! translate-x-0 translate-y-0 rounded-none sm:max-w-full"
            : isShort
              ? "w-auto max-w-[calc(100vw-2rem)]! sm:max-w-none"
              : "w-[min(88vw,1280px,calc((100dvh-9rem)*16/9))] max-w-none! sm:max-w-none",
        )}
        onTouchStart={(e) => {
          const t = e.touches[0];
          if (t) touchStart.current = { x: t.clientX, y: t.clientY };
        }}
        onTouchEnd={(e) => {
          const start = touchStart.current;
          const t = e.changedTouches[0];
          touchStart.current = null;
          if (!start || !t) return;
          const dy = t.clientY - start.y;
          const dx = t.clientX - start.x;
          if (Math.abs(dy) > 70 && Math.abs(dy) > Math.abs(dx)) {
            if (dy < 0 && hasNext) onNext();
            if (dy > 0 && hasPrev) onPrev();
          }
        }}
      >
        <DialogTitle className="sr-only">{link.title ?? "Video"}</DialogTitle>
        <DialogDescription className="sr-only">
          Use the left and right arrow keys for the previous and next video. W marks it as watched, O opens it on
          YouTube.
        </DialogDescription>
        <div className={cn("flex min-w-0 flex-col", phone && "h-full")}>
          <div
            className={cn(
              "relative bg-black",
              phone
                ? "min-h-0 flex-1"
                : isShort
                  ? "aspect-9/16 h-[min(calc(100dvh-9rem),880px)]"
                  : "aspect-video w-full",
            )}
          >
            <iframe
              key={link.id}
              src={youTubeEmbedUrl(link.videoId, link.startSeconds)}
              title={link.title ?? "YouTube video"}
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
              referrerPolicy="strict-origin-when-cross-origin"
              allowFullScreen
              className="absolute inset-0 size-full"
            />
          </div>
          <div className="pb-safe flex items-center gap-1 bg-darkroom px-2 py-2 sm:gap-2 sm:px-3">
            <div className="min-w-0 flex-1 px-1">
              <p className="truncate text-sm font-semibold">{link.title ?? "Video"}</p>
              {link.channelName && <p className="truncate text-xs text-white/60">{link.channelName}</p>}
            </div>
            <Button
              variant="ghost"
              size="icon"
              className="text-white hover:bg-white/10 hover:text-white"
              disabled={!hasPrev}
              onClick={onPrev}
              aria-label="Previous video"
            >
              <ChevronLeft />
            </Button>
            <Button
              variant="ghost"
              size="icon"
              className="text-white hover:bg-white/10 hover:text-white"
              disabled={!hasNext}
              onClick={onNext}
              aria-label="Next video"
            >
              <ChevronRight />
            </Button>
            <Button
              variant="ghost"
              size="icon"
              className="text-white hover:bg-white/10 hover:text-white"
              onClick={() => onToggleWatched(link)}
              aria-label={link.watchedAt ? "Mark as not watched" : "Mark as watched"}
              aria-pressed={Boolean(link.watchedAt)}
            >
              {link.watchedAt ? <EyeOff /> : <Eye />}
            </Button>
            <Button
              variant="ghost"
              size="icon"
              className="text-white hover:bg-white/10 hover:text-white"
              nativeButton={false}
              render={<a href={link.url} target="_blank" rel="noopener noreferrer" aria-label="Open on YouTube" />}
            >
              <ExternalLink />
            </Button>
            <Button
              variant="ghost"
              size="icon"
              className="text-white hover:bg-white/10 hover:text-white"
              onClick={onClose}
              aria-label="Close player"
            >
              <X />
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
