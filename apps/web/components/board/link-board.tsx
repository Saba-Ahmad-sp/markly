"use client";

import {
  extractLinks,
  type LinkDTO,
  MAX_LINKS_PER_SAVE,
  type NormalizedLink,
  normalizeLink,
  savedAgo,
} from "@markly/shared";
import { ClipboardPaste, Copy, FolderInput, Trash2, X } from "lucide-react";
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { CollectionPicker } from "@/components/capture/collection-picker";
import { PasteReview, type ReviewItem } from "@/components/capture/paste-review";
import { confirm } from "@/components/confirm-dialog";
import { useShell } from "@/components/shell/shell-context";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Kbd } from "@/components/ui/kbd";
import {
  deleteLinks,
  getLinksByIds,
  loadLinks,
  moveLinks,
  previewLinks,
  refreshPreview,
  restoreLinks,
  saveLinks,
  setWatched,
} from "@/lib/actions/links";
import { isDialogOpen, isTypingTarget, on } from "@/lib/client/events";
import { afterOverlayCloses } from "@/lib/client/overlay-history";
import { type Scope, scopeHref, scopeName, scopeTarget } from "@/lib/client/scope";
import { type BoardFilter, BoardHeader } from "./board-header";
import { type CardAction, LinkCard } from "./link-card";
import { MarkerRing } from "./marker-ring";
import { packColumns } from "./masonry";
import { Player } from "./player";
import { useColumns } from "./use-columns";

type Undo =
  | { kind: "save"; ids: string[] }
  | { kind: "delete"; links: LinkDTO[] }
  | { kind: "move"; moves: { id: string; from: string | null }[] };

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const reducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

function tempCard(link: NormalizedLink, collectionId: string | null): LinkDTO {
  return {
    id: `temp-${link.dedupeKey}`,
    collectionId,
    url: link.url,
    normalizedUrl: link.normalizedUrl,
    platform: link.platform,
    title: null,
    description: null,
    siteName: null,
    faviconUrl: null,
    thumbnailUrl: null,
    thumbWidth: null,
    thumbHeight: null,
    dominantColor: null,
    note: null,
    mediaKind: link.youtube?.kind ?? null,
    videoId: link.youtube?.videoId ?? null,
    durationSeconds: null,
    startSeconds: link.youtube?.startSeconds ?? null,
    publishedAt: null,
    channelName: null,
    channelUrl: null,
    watchedAt: null,
    status: "pending",
    createdAt: new Date().toISOString(),
  };
}

export function LinkBoard({
  scope,
  filter,
  initialItems,
  initialCursor,
  hasNewer,
  highlightId,
}: {
  scope: Scope;
  filter: BoardFilter;
  initialItems: LinkDTO[];
  initialCursor: string | null;
  hasNewer: boolean;
  highlightId: string | null;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const { collections, hovered } = useShell();
  const gridRef = useRef<HTMLDivElement>(null);
  const layout = useColumns(gridRef);

  const [items, setItems] = useState<LinkDTO[]>(initialItems);
  const [temps, setTemps] = useState<LinkDTO[]>([]);
  const [cursor, setCursor] = useState(initialCursor);
  const [loadingMore, setLoadingMore] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const lastSelected = useRef<string | null>(null);
  const [playingId, setPlayingId] = useState<string | null>(null);
  const [moveIds, setMoveIds] = useState<string[] | null>(null);
  const [pickForUrls, setPickForUrls] = useState<string[] | null>(null);
  const [review, setReview] = useState<{ items: ReviewItem[]; collectionId: string | null; name: string } | null>(null);
  const [pasteField, setPasteField] = useState(false);
  const [ring, setRing] = useState<string | null>(null);
  const clearRing = useCallback(() => setRing(null), []);
  const undoRef = useRef<Undo | null>(null);
  /** Latest undo(); lets earlier callbacks call it without a dependency cycle. */
  const undoFn = useRef<() => Promise<void>>(async () => {});
  const shiftPaste = useRef(0);

  const nameOf = useCallback(
    (id: string | null) => (id ? (collections.find((c) => c.id === id)?.name ?? "a collection") : "Inbox"),
    [collections],
  );
  const target = scopeTarget(scope);
  const inView = useCallback(
    (collectionId: string | null) =>
      scope.kind === "all" ||
      (scope.kind === "inbox" && collectionId === null) ||
      (scope.kind === "collection" && scope.id === collectionId),
    [scope],
  );
  const filterIsDefault = filter.type === "all" && !filter.q && filter.watched === "any";

  // ---------------------------------------------------------------- highlight (duplicate jump)
  const highlight = useCallback((id: string) => {
    const el = document.querySelector<HTMLElement>(`[data-link-id="${CSS.escape(id)}"]`);
    if (!el) return false;
    el.scrollIntoView({ block: "center", behavior: reducedMotion() ? "auto" : "smooth" });
    setRing(null);
    window.setTimeout(() => setRing(id), reducedMotion() ? 0 : 350);
    return true;
  }, []);

  useEffect(() => {
    if (!highlightId || !layout) return;
    const found = highlight(highlightId);
    // Drop ?highlight= so a refresh doesn't replay it. history.replaceState (synced by Next.js)
    // avoids a server re-render, which would remount the board and lose the marker ring.
    const params = new URLSearchParams(window.location.search);
    params.delete("highlight");
    window.history.replaceState(window.history.state, "", `${pathname}${params.size ? `?${params}` : ""}`);
    if (!found) toast("That link isn't in this view. Clear the filters to see it.");
  }, [highlightId, layout, highlight, pathname]);

  // ---------------------------------------------------------------- live preview updates (polling)
  const pendingIds = useMemo(
    () => items.filter((i) => i.status === "pending" && !i.id.startsWith("temp-")).map((i) => i.id),
    [items],
  );
  const pendingKey = pendingIds.join(",");
  useEffect(() => {
    if (!pendingKey) return;
    const ids = pendingKey.split(",");
    const started = Date.now();
    let stopped = false;
    let timer = 0;
    const tick = async () => {
      const res = await getLinksByIds(ids.slice(0, 100));
      if (stopped) return;
      if (res.ok) {
        const fresh = new Map(res.data.map((l) => [l.id, l]));
        setItems((prev) => prev.map((l) => fresh.get(l.id) ?? l));
        if (res.data.every((l) => l.status !== "pending")) return;
      }
      const elapsed = Date.now() - started;
      timer = window.setTimeout(tick, elapsed < 30_000 ? 1200 : elapsed < 120_000 ? 4000 : 15_000);
    };
    timer = window.setTimeout(tick, 900);
    return () => {
      stopped = true;
      window.clearTimeout(timer);
    };
  }, [pendingKey]);

  // ---------------------------------------------------------------- duplicates
  const showDuplicate = useCallback(
    (link: LinkDTO, collectionName: string | null, pastedInto: string | null) => {
      const where = link.collectionId ? (collectionName ?? nameOf(link.collectionId)) : "Inbox";
      const canMoveHere = link.collectionId !== pastedInto;
      toast("Link already exists", {
        description: `In ${where}, ${savedAgo(link.createdAt)}`,
        action: canMoveHere
          ? {
              label: "Move here",
              onClick: async () => {
                const res = await moveLinks([link.id], pastedInto);
                if (!res.ok) return void toast.error(res.error);
                toast(`Moved to ${nameOf(pastedInto)}`);
                router.push(`${scopeHref(pastedInto)}?highlight=${link.id}`);
                router.refresh();
              },
            }
          : undefined,
      });
      if (items.some((i) => i.id === link.id) && highlight(link.id)) return;
      router.push(`${scopeHref(link.collectionId)}?highlight=${link.id}`);
    },
    [items, highlight, nameOf, router],
  );

  // ---------------------------------------------------------------- saving
  const doSave = useCallback(
    async (urls: string[], collectionId: string | null) => {
      const links = urls.map(normalizeLink).filter((l): l is NormalizedLink => l !== null);
      if (links.length === 0) return;
      const visible = inView(collectionId) && filterIsDefault;
      // No ghost card for links already on screen (they're duplicates).
      const onScreen = (l: NormalizedLink) =>
        items.some((i) => i.normalizedUrl === l.normalizedUrl || (l.youtube && i.videoId === l.youtube.videoId));
      const optimistic = links.filter((l) => !onScreen(l)).map((l) => tempCard(l, collectionId));
      if (visible) setTemps((t) => [...optimistic, ...t]);

      const savedLinks: LinkDTO[] = [];
      const dupes: { link: LinkDTO; collectionName: string | null }[] = [];
      let error: string | null = null;
      for (let i = 0; i < links.length; i += MAX_LINKS_PER_SAVE) {
        const chunk = links.slice(i, i + MAX_LINKS_PER_SAVE).map((l) => l.url);
        const res = await saveLinks({ urls: chunk, collectionId });
        if (!res.ok) {
          error = res.error;
          break;
        }
        for (const r of res.data) {
          if (r.status === "saved") savedLinks.push(r.link);
          if (r.status === "duplicate") dupes.push({ link: r.link, collectionName: r.collectionName });
        }
      }
      const tempIds = new Set(optimistic.map((o) => o.id));
      setTemps((t) => t.filter((x) => !tempIds.has(x.id)));
      if (error) return void toast.error(error);

      if (visible && savedLinks.length) setItems((prev) => [...savedLinks, ...prev]);
      if (savedLinks.length) {
        undoRef.current = { kind: "save", ids: savedLinks.map((l) => l.id) };
        const where = nameOf(collectionId);
        toast(savedLinks.length === 1 ? `Saved to ${where}` : `Saved ${savedLinks.length} links to ${where}`, {
          description:
            dupes.length && links.length > 1
              ? `${plural(dupes.length, "link was", "links were")} already saved.`
              : undefined,
          action: {
            label: "Undo",
            onClick: () => void undoFn.current(),
          },
          cancel: !visible
            ? { label: "Show", onClick: () => router.push(`${scopeHref(collectionId)}?highlight=${savedLinks[0]?.id}`) }
            : undefined,
        });
        router.refresh();
      }
      if (links.length === 1 && dupes[0]) showDuplicate(dupes[0].link, dupes[0].collectionName, collectionId);
    },
    [items, inView, filterIsDefault, nameOf, router, showDuplicate],
  );

  /** Entry point for every capture path: paste, drop, palette, paste button, WhatsApp import. */
  const capture = useCallback(
    async (urls: string[], collectionId: string | null) => {
      const links = urls.map(normalizeLink).filter((l): l is NormalizedLink => l !== null);
      if (links.length === 0) return void toast("No link found in what you pasted.");
      if (links.length === 1) return doSave(urls, collectionId);
      const res = await previewLinks(links.map((l) => l.url));
      if (!res.ok) return void toast.error(res.error);
      setReview({
        collectionId,
        name: nameOf(collectionId),
        items: links.map((link, i) => {
          const ex = res.data[i]?.existing;
          return {
            link,
            existing: ex
              ? {
                  linkId: ex.linkId,
                  collectionName: ex.collectionName,
                  href: `${scopeHref(ex.collectionId)}?highlight=${ex.linkId}`,
                }
              : null,
          };
        }),
      });
    },
    [doSave, nameOf],
  );

  // Paste anywhere on the page (PLAN.md §8a).
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === "v") shiftPaste.current = Date.now();
    };
    const onPaste = (e: ClipboardEvent) => {
      if (isTypingTarget(e.target) || isDialogOpen()) return;
      const data = e.clipboardData;
      if (!data) return;
      const links = extractLinks({
        uriList: data.getData("text/uri-list"),
        html: data.getData("text/html"),
        text: data.getData("text/plain"),
      });
      e.preventDefault();
      if (links.length === 0) return void toast("No link found in what you pasted.");
      const urls = links.map((l) => l.url);
      if (Date.now() - shiftPaste.current < 1500) {
        shiftPaste.current = 0;
        return setPickForUrls(urls);
      }
      const hoverTarget = hovered.current;
      void capture(urls, hoverTarget !== null && hoverTarget !== undefined ? hoverTarget : target);
    };
    window.addEventListener("keydown", onKeyDown, true);
    document.addEventListener("paste", onPaste);
    return () => {
      window.removeEventListener("keydown", onKeyDown, true);
      document.removeEventListener("paste", onPaste);
    };
  }, [capture, hovered, target]);

  useEffect(
    () =>
      on("markly:save", ({ urls, collectionId, pickCollection }) => {
        if (pickCollection) return setPickForUrls(urls);
        void capture(urls, collectionId === undefined ? target : collectionId);
      }),
    [capture, target],
  );

  useEffect(
    () =>
      on("markly:moved", ({ ids, collectionId }) => {
        const set = new Set(ids);
        setItems((prev) =>
          inView(collectionId)
            ? prev.map((l) => (set.has(l.id) ? { ...l, collectionId } : l))
            : prev.filter((l) => !set.has(l.id)),
        );
        setSelected(new Set());
      }),
    [inView],
  );

  // Drop links from other tabs onto the grid.
  const onDrop = (e: React.DragEvent) => {
    if (e.dataTransfer.types.includes("application/x-markly-links")) return;
    const links = extractLinks({
      uriList: e.dataTransfer.getData("text/uri-list"),
      text: e.dataTransfer.getData("text/plain"),
      html: e.dataTransfer.getData("text/html"),
    });
    if (links.length) {
      e.preventDefault();
      void capture(
        links.map((l) => l.url),
        target,
      );
    }
  };

  // ---------------------------------------------------------------- actions
  const undo = useCallback(async () => {
    const last = undoRef.current;
    undoRef.current = null;
    if (!last) return;
    if (last.kind === "save") {
      const res = await deleteLinks(last.ids);
      if (!res.ok) return void toast.error(res.error);
      const set = new Set(last.ids);
      setItems((prev) => prev.filter((l) => !set.has(l.id)));
      toast(`Removed ${plural(last.ids.length, "link")} you just saved`);
    } else if (last.kind === "delete") {
      const res = await restoreLinks(
        last.links.map((l) => ({ url: l.url, collectionId: l.collectionId, note: l.note, watchedAt: l.watchedAt })),
      );
      if (!res.ok) return void toast.error(res.error);
      setItems((prev) => [...res.data.filter((l) => inView(l.collectionId)), ...prev]);
      toast(`Restored ${plural(res.data.length, "link")}`);
    } else {
      const groups = new Map<string | null, string[]>();
      for (const m of last.moves) groups.set(m.from, [...(groups.get(m.from) ?? []), m.id]);
      for (const [from, ids] of groups) await moveLinks(ids, from);
      toast("Moved back");
    }
    router.refresh();
  }, [inView, router]);
  undoFn.current = undo;

  const deleteMany = useCallback(
    async (ids: string[]) => {
      const set = new Set(ids);
      const snapshot = items.filter((l) => set.has(l.id));
      const one = snapshot.length === 1 ? snapshot[0] : null;
      const ok = await confirm({
        title: one ? "Delete this link?" : `Delete ${plural(ids.length, "link")}?`,
        description: one
          ? `"${one.title ?? one.url}" will be removed from Markly. You can undo right after.`
          : "They will be removed from Markly. You can undo right after.",
        action: one ? "Delete link" : `Delete ${plural(ids.length, "link")}`,
        destructive: true,
      });
      if (!ok) return;
      setItems((prev) => prev.filter((l) => !set.has(l.id)));
      setSelected(new Set());
      const res = await deleteLinks(ids);
      if (!res.ok) {
        setItems((prev) => [...snapshot, ...prev]);
        return void toast.error(res.error);
      }
      undoRef.current = { kind: "delete", links: snapshot };
      toast(`Deleted ${plural(ids.length, "link")}`, { action: { label: "Undo", onClick: () => void undo() } });
      router.refresh();
    },
    [items, router, undo],
  );

  const moveMany = useCallback(
    async (ids: string[], to: string | null) => {
      const set = new Set(ids);
      const moves = items.filter((l) => set.has(l.id)).map((l) => ({ id: l.id, from: l.collectionId }));
      const res = await moveLinks(ids, to);
      if (!res.ok) return void toast.error(res.error);
      setItems((prev) =>
        inView(to)
          ? prev.map((l) => (set.has(l.id) ? { ...l, collectionId: to } : l))
          : prev.filter((l) => !set.has(l.id)),
      );
      setSelected(new Set());
      undoRef.current = { kind: "move", moves };
      toast(`Moved ${plural(ids.length, "link")} to ${nameOf(to)}`, {
        action: { label: "Undo", onClick: () => void undo() },
      });
      router.refresh();
    },
    [items, inView, nameOf, router, undo],
  );

  const copyLinks = useCallback(async (links: LinkDTO[]) => {
    const text = links.map((l) => l.url).join("\n");
    try {
      if (typeof ClipboardItem !== "undefined" && navigator.clipboard.write) {
        const html = links
          .map((l) => `<a href="${l.url}">${(l.title ?? l.url).replace(/</g, "&lt;")}</a>`)
          .join("<br>");
        await navigator.clipboard.write([
          new ClipboardItem({
            "text/plain": new Blob([text], { type: "text/plain" }),
            "text/html": new Blob([html], { type: "text/html" }),
          }),
        ]);
      } else await navigator.clipboard.writeText(text);
      toast(links.length === 1 ? "Link copied" : `Copied ${links.length} links`);
    } catch {
      toast.error("Couldn't copy. Your browser blocked clipboard access.");
    }
  }, []);

  const toggleWatched = useCallback(async (link: LinkDTO) => {
    const res = await setWatched([link.id], !link.watchedAt);
    if (!res.ok) return void toast.error(res.error);
    setItems((prev) => prev.map((l) => (l.id === link.id ? { ...l, watchedAt: res.data } : l)));
    toast(res.data ? "Marked as watched" : "Marked as not watched");
  }, []);

  const toggleSelect = useCallback(
    (id: string, range: boolean) => {
      setSelected((prev) => {
        const next = new Set(prev);
        if (range && lastSelected.current) {
          const ids = items.map((i) => i.id);
          const a = ids.indexOf(lastSelected.current);
          const b = ids.indexOf(id);
          if (a !== -1 && b !== -1) {
            for (const x of ids.slice(Math.min(a, b), Math.max(a, b) + 1)) next.add(x);
            return next;
          }
        }
        if (next.has(id)) next.delete(id);
        else next.add(id);
        lastSelected.current = id;
        return next;
      });
    },
    [items],
  );

  const onAction = useCallback(
    async (action: CardAction, link: LinkDTO) => {
      if (action === "open") {
        if (link.platform === "youtube" && link.videoId) setPlayingId(link.id);
        else window.open(link.url, "_blank", "noopener,noreferrer");
      } else if (action === "select") toggleSelect(link.id, false);
      else if (action === "original") window.open(link.url, "_blank", "noopener,noreferrer");
      else if (action === "move") setMoveIds([link.id]);
      else if (action === "copy") void copyLinks([link]);
      else if (action === "delete") void deleteMany([link.id]);
      else if (action === "watched") void toggleWatched(link);
      else if (action === "refresh") {
        const res = await refreshPreview([link.id]);
        if (!res.ok) return void toast.error(res.error);
        setItems((prev) => prev.map((l) => (l.id === link.id ? { ...l, status: "pending" } : l)));
      }
    },
    [copyLinks, deleteMany, toggleWatched, toggleSelect],
  );

  const ordered = useMemo(() => [...temps, ...items], [temps, items]);

  const selectedRef = useRef(selected);
  selectedRef.current = selected;
  const dragIds = useCallback(() => [...selectedRef.current], []);

  // Keyboard: Ctrl A, Escape, Delete, Ctrl C, Ctrl Z, E (move)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (isTypingTarget(e.target) || isDialogOpen()) return;
      const mod = e.ctrlKey || e.metaKey;
      const sel = [...selectedRef.current];
      if (mod && e.key.toLowerCase() === "a") {
        e.preventDefault();
        setSelected(new Set(items.map((i) => i.id)));
      } else if (e.key === "Escape" && sel.length) setSelected(new Set());
      else if ((e.key === "Delete" || e.key === "Backspace") && sel.length) {
        e.preventDefault();
        void deleteMany(sel);
      } else if (mod && e.key.toLowerCase() === "z" && !e.shiftKey && undoRef.current) {
        e.preventDefault();
        void undo();
      } else if (e.key.toLowerCase() === "e" && !mod && sel.length) setMoveIds(sel);
    };
    const onCopy = (e: ClipboardEvent) => {
      const sel = selectedRef.current;
      if (!sel.size || isTypingTarget(e.target) || window.getSelection()?.toString()) return;
      const links = items.filter((l) => sel.has(l.id));
      e.preventDefault();
      e.clipboardData?.setData("text/plain", links.map((l) => l.url).join("\n"));
      e.clipboardData?.setData(
        "text/html",
        links.map((l) => `<a href="${l.url}">${(l.title ?? l.url).replace(/</g, "&lt;")}</a>`).join("<br>"),
      );
      toast(links.length === 1 ? "Link copied" : `Copied ${links.length} links`);
    };
    window.addEventListener("keydown", onKey);
    document.addEventListener("copy", onCopy);
    return () => {
      window.removeEventListener("keydown", onKey);
      document.removeEventListener("copy", onCopy);
    };
  }, [items, deleteMany, undo]);

  // ---------------------------------------------------------------- infinite scroll
  const sentinel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = sentinel.current;
    if (!el || !cursor) return;
    const io = new IntersectionObserver(
      async ([entry]) => {
        if (!entry?.isIntersecting || loadingMore) return;
        setLoadingMore(true);
        const res = await loadLinks(
          {
            collection: scope.kind === "collection" ? scope.id : scope.kind,
            type: filter.type,
            q: filter.q,
            watched: filter.watched,
          },
          cursor,
        );
        setLoadingMore(false);
        if (!res.ok) return void toast.error(res.error);
        setItems((prev) => {
          const seen = new Set(prev.map((p) => p.id));
          return [...prev, ...res.data.items.filter((i) => !seen.has(i.id))];
        });
        setCursor(res.data.nextCursor);
      },
      { rootMargin: "800px" },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [cursor, loadingMore, scope, filter]);

  // ---------------------------------------------------------------- player navigation
  const playable = useMemo(() => items.filter((i) => i.platform === "youtube" && i.videoId), [items]);
  const playIndex = playable.findIndex((p) => p.id === playingId);
  const playing = playIndex >= 0 ? (playable[playIndex] ?? null) : null;

  // ---------------------------------------------------------------- paste button (touch, or anyone)
  const pasteFromClipboard = async () => {
    try {
      const text = await navigator.clipboard.readText();
      const links = extractLinks({ text });
      if (!links.length) return void toast("No link found on your clipboard. Copy a link first.");
      void capture(
        links.map((l) => l.url),
        target,
      );
    } catch {
      setPasteField(true);
    }
  };

  const columns = layout ? packColumns(ordered, layout.columns, layout.width, layout.gap) : null;
  const tempIds = new Set(temps.map((t) => t.id));
  const selectionMode = selected.size > 0;
  const empty = ordered.length === 0;

  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: drop zone for links dragged from other tabs; keyboard users paste instead
    <div
      className="mx-auto w-full max-w-[1680px] px-3 pb-32 sm:px-5 lg:px-8"
      onDragOver={(e) => e.preventDefault()}
      onDrop={onDrop}
    >
      <BoardHeader scope={scope} filter={filter} count={items.length} onPaste={pasteFromClipboard} />

      {hasNewer && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-card px-4 py-3 text-sm">
          <span>Showing the links around the one you were looking for.</span>
          <Button variant="outline" size="sm" onClick={() => router.replace(pathname)}>
            Show newest links
          </Button>
        </div>
      )}

      <div ref={gridRef} className="w-full">
        {empty ? (
          <EmptyState
            scope={scope}
            filtered={!filterIsDefault}
            onPaste={pasteFromClipboard}
            onClear={() => router.push(pathname)}
          />
        ) : columns && layout ? (
          <div className="flex items-start" style={{ gap: layout.gap }}>
            {columns.map((col, i) => (
              <div
                // biome-ignore lint/suspicious/noArrayIndexKey: columns are positional
                key={i}
                className="flex min-w-0 flex-1 flex-col"
                style={{ gap: layout.gap }}
              >
                {col.map((link) => (
                  <LinkCard
                    key={link.id}
                    link={link}
                    optimistic={tempIds.has(link.id)}
                    selected={selected.has(link.id)}
                    selectionMode={selectionMode}
                    highlighted={ring === link.id}
                    onToggleSelect={toggleSelect}
                    onAction={onAction}
                    dragIds={dragIds}
                  />
                ))}
              </div>
            ))}
          </div>
        ) : (
          <div className="columns-2 gap-2 sm:columns-3 lg:columns-4 xl:columns-5">
            {ordered.map((link) => (
              <div key={link.id} className="mb-3 break-inside-avoid">
                <LinkCard
                  link={link}
                  selected={false}
                  selectionMode={false}
                  highlighted={false}
                  onToggleSelect={toggleSelect}
                  onAction={onAction}
                  dragIds={dragIds}
                />
              </div>
            ))}
          </div>
        )}
        <div ref={sentinel} aria-hidden className="h-px" />
        {loadingMore && <p className="py-6 text-center text-sm text-muted-foreground">Loading more links…</p>}
      </div>

      {/* Phone: floating Paste button in thumb reach (PLAN.md §9a) */}
      {!selectionMode && !empty && (
        <Button
          size="lg"
          onClick={pasteFromClipboard}
          className="fixed right-4 z-30 h-14 gap-2 rounded-full px-5 text-base font-semibold shadow-lg md:hidden"
          style={{ bottom: "calc(env(safe-area-inset-bottom) + 16px)" }}
        >
          <ClipboardPaste className="size-5" /> Paste
        </Button>
      )}

      {selectionMode && (
        <div
          role="toolbar"
          aria-label="Selected links"
          className="fixed inset-x-3 z-30 mx-auto flex max-w-xl items-center gap-1 rounded-xl bg-foreground px-2 py-2 text-background shadow-xl sm:inset-x-auto sm:left-1/2 sm:-translate-x-1/2"
          style={{ bottom: "calc(env(safe-area-inset-bottom) + 16px)" }}
        >
          <span className="px-2 text-sm font-semibold tabular-nums">{selected.size} selected</span>
          <div className="ml-auto flex items-center gap-1">
            <Button
              variant="ghost"
              className="text-background hover:bg-background/15 hover:text-background"
              onClick={() => setMoveIds([...selected])}
              aria-label="Move"
            >
              <FolderInput /> <span className="hidden sm:inline">Move</span>
            </Button>
            <Button
              variant="ghost"
              className="text-background hover:bg-background/15 hover:text-background"
              onClick={() => void copyLinks(items.filter((l) => selected.has(l.id)))}
              aria-label="Copy links"
            >
              <Copy /> <span className="hidden sm:inline">Copy links</span>
            </Button>
            <Button
              variant="ghost"
              className="text-background hover:bg-background/15 hover:text-background"
              onClick={() => void deleteMany([...selected])}
              aria-label="Delete"
            >
              <Trash2 /> <span className="hidden sm:inline">Delete</span>
            </Button>
            <Button
              variant="ghost"
              size="icon"
              className="text-background hover:bg-background/15 hover:text-background"
              aria-label="Clear selection"
              onClick={() => setSelected(new Set())}
            >
              <X />
            </Button>
          </div>
        </div>
      )}

      <Player
        link={playing}
        hasPrev={playIndex > 0}
        hasNext={playIndex >= 0 && playIndex < playable.length - 1}
        onPrev={() => setPlayingId(playable[playIndex - 1]?.id ?? null)}
        onNext={() => setPlayingId(playable[playIndex + 1]?.id ?? null)}
        onClose={() => setPlayingId(null)}
        onToggleWatched={toggleWatched}
      />

      <CollectionPicker
        open={moveIds !== null}
        title={moveIds && moveIds.length > 1 ? `Move ${moveIds.length} links` : "Move link"}
        description="Choose where it should live."
        excludeId={scope.kind === "collection" ? scope.id : scope.kind === "inbox" ? null : undefined}
        onClose={() => setMoveIds(null)}
        onPick={(id) => {
          const ids = moveIds ?? [];
          setMoveIds(null);
          void moveMany(ids, id);
        }}
      />

      <CollectionPicker
        open={pickForUrls !== null}
        title="Save to…"
        description="Pick a collection for what you pasted."
        onClose={() => setPickForUrls(null)}
        onPick={(id) => {
          const urls = pickForUrls ?? [];
          setPickForUrls(null);
          void capture(urls, id);
          router.refresh();
        }}
      />

      <PasteReview
        key={review ? review.items.map((i) => i.link.dedupeKey).join() : "none"}
        items={review?.items ?? null}
        targetName={review?.name ?? scopeName(scope)}
        onClose={() => setReview(null)}
        onGoTo={(href) => {
          afterOverlayCloses(() => router.push(href));
          setReview(null);
        }}
        onConfirm={(urls) => {
          const r = review;
          setReview(null);
          if (r) void doSave(urls, r.collectionId);
        }}
      />

      <PasteField
        open={pasteField}
        onClose={() => setPasteField(false)}
        onSubmit={(text) => {
          setPasteField(false);
          const links = extractLinks({ text });
          if (!links.length) return void toast("No link found in what you pasted.");
          void capture(
            links.map((l) => l.url),
            target,
          );
        }}
      />

      {ring && <MarkerRing key={ring} linkId={ring} onDone={clearRing} />}
    </div>
  );
}

/** Fallback when the browser won't let us read the clipboard: a field to long-press-paste into. */
function PasteField({
  open,
  onClose,
  onSubmit,
}: {
  open: boolean;
  onClose: () => void;
  onSubmit: (text: string) => void;
}) {
  const [value, setValue] = useState("");
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader className="pr-8">
          <DialogTitle className="font-condensed text-xl">Paste a link</DialogTitle>
          <DialogDescription>Your browser didn't share the clipboard. Paste the link here instead.</DialogDescription>
        </DialogHeader>
        <form
          className="grid gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            onSubmit(value);
            setValue("");
          }}
        >
          <textarea
            autoFocus
            rows={3}
            value={value}
            onChange={(e) => setValue(e.target.value)}
            placeholder="https://youtu.be/…"
            aria-label="Link to save"
            className="rounded-lg border border-input bg-background p-3 text-base outline-none focus-visible:ring-2 focus-visible:ring-ring"
          />
          <Button type="submit" disabled={!value.trim()}>
            Save link
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function EmptyState({
  scope,
  filtered,
  onPaste,
  onClear,
}: {
  scope: Scope;
  filtered: boolean;
  onPaste: () => void;
  onClear: () => void;
}) {
  if (filtered) {
    return (
      <div className="mx-auto max-w-md py-24 text-center">
        <p className="font-condensed text-2xl font-bold">No links match</p>
        <p className="mt-2 text-muted-foreground">Try fewer words, or clear the filters.</p>
        <Button variant="outline" className="mt-6" onClick={onClear}>
          Clear filters
        </Button>
      </div>
    );
  }
  const where = scopeName(scope);
  const title =
    scope.kind === "collection" ? `${where} is empty` : scope.kind === "inbox" ? "Inbox is empty" : "Nothing saved yet";
  const lands =
    scope.kind === "collection"
      ? ` It saves straight into ${where}.`
      : scope.kind === "inbox"
        ? " Links you save outside a collection land here."
        : " It lands in your Inbox.";
  return (
    <div className="mx-auto max-w-md py-24 text-center">
      <p className="font-condensed text-3xl font-bold">{title}</p>
      <p className="mt-3 text-muted-foreground">
        {/* Hint by input type, not width: an iPad without a keyboard can't press Ctrl V. */}
        <span className="touch:hidden">
          Copy a YouTube link anywhere, come back here and press{" "}
          <span className="whitespace-nowrap">
            <Kbd>Ctrl</Kbd> <Kbd>V</Kbd>
          </span>
          .
        </span>
        <span className="hidden touch:inline">Copy a YouTube link, then tap Paste.</span>
        {lands}
      </p>
      <Button className="mt-6 gap-2" onClick={onPaste}>
        <ClipboardPaste className="size-4" /> Paste a link
      </Button>
    </div>
  );
}
