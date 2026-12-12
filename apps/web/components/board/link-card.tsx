"use client";

import { formatDuration, type LinkDTO, relativeTime } from "@markly/shared";
import {
  Check,
  Copy,
  ExternalLink,
  Eye,
  EyeOff,
  FolderInput,
  MoreHorizontal,
  Play,
  RefreshCw,
  SquareCheck,
  Trash2,
} from "lucide-react";
import { memo } from "react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { CARD_DRAG_TYPE } from "@/lib/client/events";
import { cn } from "@/lib/utils";
import { PlatformGlyph } from "./platform-glyph";

export type CardAction = "open" | "select" | "move" | "copy" | "delete" | "watched" | "refresh" | "original";

/** A readable name for a link with no usable title (YouTube's "- YouTube" pages, failed fetches). */
function fallbackTitle(link: LinkDTO): string {
  if (link.videoId)
    return link.mediaKind === "short" ? `YouTube Short ${link.videoId}` : `YouTube video ${link.videoId}`;
  try {
    const u = new URL(link.url);
    const path = decodeURIComponent(u.pathname).replace(/\/+$/, "").split("/").filter(Boolean).pop();
    return path ? `${u.hostname.replace(/^www\./, "")}/${path}` : u.hostname.replace(/^www\./, "");
  } catch {
    return link.url;
  }
}

function usableTitle(link: LinkDTO): string | null {
  const t = link.title?.trim();
  if (!t || /^-?\s*YouTube$/i.test(t)) return null;
  return t;
}

function hostOf(url: string) {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}

export interface LinkCardProps {
  link: LinkDTO;
  selected: boolean;
  selectionMode: boolean;
  highlighted: boolean;
  /** Optimistic card that has not been saved yet. */
  optimistic?: boolean;
  onToggleSelect: (id: string, range: boolean) => void;
  onAction: (action: CardAction, link: LinkDTO) => void;
  dragIds: () => string[];
}

function CardMenu({ link, onAction }: Pick<LinkCardProps, "link" | "onAction">) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            variant="secondary"
            size="icon-sm"
            aria-label={`More actions for ${usableTitle(link) ?? fallbackTitle(link)}`}
            className="group/menu relative size-11 rounded-full border-0 bg-transparent p-0 text-white shadow-none hover:bg-transparent can-hover:size-8 can-hover:opacity-0 can-hover:group-hover/card:opacity-100 can-hover:focus-visible:opacity-100 data-popup-open:opacity-100"
          />
        }
      >
        <span className="flex size-8 items-center justify-center rounded-full bg-black/50 backdrop-blur-sm transition-colors group-hover/menu:bg-black/70">
          <MoreHorizontal className="size-4" />
        </span>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-48">
        <DropdownMenuItem onClick={() => onAction("select", link)}>
          <SquareCheck /> Select
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => onAction("move", link)}>
          <FolderInput /> Move to…
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => onAction("copy", link)}>
          <Copy /> Copy link
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => onAction("original", link)}>
          <ExternalLink /> Open original
        </DropdownMenuItem>
        {link.platform === "youtube" && (
          <DropdownMenuItem onClick={() => onAction("watched", link)}>
            {link.watchedAt ? <EyeOff /> : <Eye />} {link.watchedAt ? "Mark as not watched" : "Mark as watched"}
          </DropdownMenuItem>
        )}
        <DropdownMenuItem onClick={() => onAction("refresh", link)}>
          <RefreshCw /> Refresh preview
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem variant="destructive" onClick={() => onAction("delete", link)}>
          <Trash2 /> Delete
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function Frame({ link, optimistic }: { link: LinkDTO; optimistic?: boolean }) {
  const isShort = link.mediaKind === "short";
  const ratio =
    link.thumbWidth && link.thumbHeight
      ? `${link.thumbWidth} / ${link.thumbHeight}`
      : isShort
        ? "9 / 16"
        : link.mediaKind === "video" || link.mediaKind === "live"
          ? "16 / 9"
          : "4 / 3";
  const pending = link.status === "pending" || optimistic;

  if (link.thumbnailUrl) {
    return (
      <div
        className="relative overflow-hidden bg-muted"
        style={{ aspectRatio: ratio, backgroundColor: link.dominantColor ?? undefined }}
      >
        {/* biome-ignore lint/performance/noImgElement: thumbnails are already 800px WebP from our own storage */}
        <img
          src={link.thumbnailUrl}
          alt={link.title ?? ""}
          width={link.thumbWidth ?? undefined}
          height={link.thumbHeight ?? undefined}
          loading="lazy"
          decoding="async"
          draggable={false}
          className="absolute inset-0 size-full object-cover transition-opacity duration-200"
        />
      </div>
    );
  }
  if (pending) {
    return (
      <div
        role="img"
        className="relative overflow-hidden bg-muted"
        style={{ aspectRatio: ratio }}
        aria-label="Loading preview"
      >
        <div className="shimmer absolute inset-0" />
        {link.platform === "youtube" && (
          <Play
            className="absolute top-1/2 left-1/2 size-6 -translate-x-1/2 -translate-y-1/2 text-muted-foreground/60"
            aria-hidden
          />
        )}
      </div>
    );
  }
  // No image: a designed text card, never a broken image (PLAN.md §9).
  return (
    <div
      className="flex flex-col justify-between gap-4 bg-muted p-4"
      style={{ aspectRatio: isShort ? "9 / 16" : "4 / 3" }}
    >
      <p className="line-clamp-5 font-condensed text-xl leading-[1.05] font-bold text-foreground">
        {usableTitle(link) ?? fallbackTitle(link)}
      </p>
      <p className="flex items-center gap-1.5 truncate text-xs text-muted-foreground">
        <PlatformGlyph platform={link.platform} className="size-3.5 shrink-0" />
        {link.siteName ?? hostOf(link.url)}
      </p>
      {link.status === "failed" && (
        <p className="text-2xs text-muted-foreground">No preview. Use ⋯ → Refresh preview to try again.</p>
      )}
    </div>
  );
}

function LinkCardInner({
  link,
  selected,
  selectionMode,
  highlighted,
  optimistic,
  onToggleSelect,
  onAction,
  dragIds,
}: LinkCardProps) {
  const isShort = link.mediaKind === "short";
  const isVideo = link.platform === "youtube";
  const title = usableTitle(link) ?? (link.status === "pending" ? "Loading…" : fallbackTitle(link));
  const duration = formatDuration(link.durationSeconds);
  const meta = link.channelName ?? link.siteName ?? hostOf(link.url);
  const textOnly = !link.thumbnailUrl && link.status !== "pending" && !optimistic;

  return (
    <article
      data-link-id={link.id}
      data-url={link.normalizedUrl}
      data-selected={selected || undefined}
      aria-busy={link.status === "pending" || optimistic || undefined}
      draggable={!optimistic}
      onDragStart={(e) => {
        const ids = dragIds();
        e.dataTransfer.setData(CARD_DRAG_TYPE, JSON.stringify(ids.includes(link.id) ? ids : [link.id]));
        e.dataTransfer.setData("text/uri-list", link.url);
        e.dataTransfer.setData("text/plain", link.url);
        e.dataTransfer.effectAllowed = "copyMove";
      }}
      className={cn(
        "group/card relative overflow-hidden rounded-card border border-border bg-card transition-[transform,box-shadow] duration-200 ease-out-quick",
        "can-hover:hover:-translate-y-0.5 can-hover:hover:shadow-[0_0_0_1px_var(--foreground)]",
        // Yellow alone is too faint on the light table: pair it with a graphite edge (3:1+).
        (selected || highlighted) && "shadow-[0_0_0_2px_var(--foreground)] outline-3 outline-offset-2 outline-marker",
        optimistic && "pointer-events-none",
      )}
    >
      {/* The whole card is the open button; menus and checkbox sit above it. */}
      <button
        type="button"
        onContextMenu={(e) => {
          // Long-press on touch screens opens the context menu event: use it to select.
          if (window.matchMedia("(pointer: coarse)").matches) {
            e.preventDefault();
            onToggleSelect(link.id, false);
          }
        }}
        className="absolute inset-0 z-10 cursor-pointer [-webkit-touch-callout:none] rounded-card outline-none focus-visible:ring-3 focus-visible:ring-ring focus-visible:ring-inset"
        aria-label={`${isVideo ? "Play" : "Open"} ${title}`}
        onClick={(e) => {
          if (selectionMode || e.shiftKey || e.ctrlKey || e.metaKey) {
            e.preventDefault();
            onToggleSelect(link.id, e.shiftKey);
          } else onAction("open", link);
        }}
        onKeyDown={(e) => {
          if (e.key === " ") {
            e.preventDefault();
            onToggleSelect(link.id, e.shiftKey);
          }
        }}
      />

      <div className="relative">
        <div className={cn(link.watchedAt && "opacity-55")}>
          <Frame link={link} optimistic={optimistic} />
        </div>
        {isShort && link.thumbnailUrl && (
          <span className="absolute top-2 left-10 rounded-sm bg-overlay px-1.5 py-0.5 text-2xs font-semibold text-white">
            Shorts
          </span>
        )}
        {duration && !isShort && (
          <span className="absolute right-2 bottom-2 rounded-sm bg-overlay px-1.5 py-0.5 text-2xs font-semibold tabular-nums text-white">
            {duration}
          </span>
        )}
        {link.watchedAt && (
          <span className="absolute bottom-2 left-2 rounded-sm bg-overlay px-1.5 py-0.5 text-2xs font-semibold text-white">
            Watched
          </span>
        )}
      </div>

      {/* Caption. Shorts with an image overlay it on a dark fade. */}
      {isShort && link.thumbnailUrl ? (
        <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-linear-to-t from-black/85 via-black/60 to-transparent px-3 pt-10 pb-3 text-white">
          <p className="line-clamp-2 text-meta leading-snug font-semibold">{title}</p>
          <p className="mt-1 flex justify-between gap-2 text-2xs text-white/75">
            <span className="truncate">{meta}</span>
            <time className="shrink-0" dateTime={link.createdAt} suppressHydrationWarning>
              {relativeTime(link.createdAt)}
            </time>
          </p>
        </div>
      ) : (
        !textOnly && (
          <div className="px-3 pt-2 pb-2.5">
            <p className="line-clamp-2 text-meta leading-snug font-semibold">{title}</p>
            <p className="mt-1 flex items-center justify-between gap-2 text-2xs text-muted-foreground">
              <span className="flex min-w-0 items-center gap-1.5">
                <PlatformGlyph platform={link.platform} className="size-3 shrink-0" />
                <span className="truncate">{meta}</span>
              </span>
              <time className="shrink-0" dateTime={link.createdAt} suppressHydrationWarning>
                {relativeTime(link.createdAt)}
              </time>
            </p>
          </div>
        )
      )}

      {!optimistic && (
        <>
          <div className="absolute top-0.5 left-0.5 z-20 can-hover:top-1 can-hover:left-1">
            {/* biome-ignore lint/a11y/useSemanticElements: styled toggle over an image; role + aria-checked give checkbox semantics */}
            <button
              type="button"
              role="checkbox"
              aria-checked={selected}
              aria-label={selected ? `Deselect ${title}` : `Select ${title}`}
              onClick={(e) => onToggleSelect(link.id, e.shiftKey)}
              className={cn(
                "group/check flex size-11 items-center justify-center rounded-md outline-none transition-opacity focus-visible:ring-2 focus-visible:ring-ring can-hover:size-9",
                selected || selectionMode
                  ? "opacity-100"
                  : "pointer-events-none opacity-0 can-hover:pointer-events-auto can-hover:group-hover/card:opacity-100 focus-visible:pointer-events-auto focus-visible:opacity-100",
              )}
            >
              <span
                className={cn(
                  "flex size-6 items-center justify-center rounded-md border-2 shadow-sm backdrop-blur-sm",
                  selected
                    ? "border-marker bg-marker text-primary-foreground"
                    : "border-white/90 bg-black/30 text-white",
                )}
              >
                {selected && <Check className="size-4" strokeWidth={3} />}
              </span>
            </button>
          </div>
          <div className="absolute top-0.5 right-0.5 z-20 can-hover:top-2 can-hover:right-2">
            <CardMenu link={link} onAction={onAction} />
          </div>
        </>
      )}
    </article>
  );
}

export const LinkCard = memo(LinkCardInner);
