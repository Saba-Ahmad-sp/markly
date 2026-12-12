"use client";

import type { CollectionDTO } from "@markly/shared";
import { extractLinks } from "@markly/shared";
import { ArrowDown, ArrowUp, FolderPlus, Inbox, LayoutGrid, MoreHorizontal, Pencil, Trash2 } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { confirm } from "@/components/confirm-dialog";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { createCollection, deleteCollection, moveCollection, renameCollection } from "@/lib/actions/collections";
import { moveLinks } from "@/lib/actions/links";
import { CARD_DRAG_TYPE, emit } from "@/lib/client/events";
import { afterOverlayCloses } from "@/lib/client/overlay-history";
import { scopeHref } from "@/lib/client/scope";
import { cn } from "@/lib/utils";
import { useShell } from "./shell-context";

function useDropTarget(collectionId: string | null, label: string) {
  const [over, setOver] = useState(false);
  const router = useRouter();
  const accepts = (e: React.DragEvent) =>
    e.dataTransfer.types.includes(CARD_DRAG_TYPE) ||
    e.dataTransfer.types.includes("text/uri-list") ||
    e.dataTransfer.types.includes("text/plain");
  return {
    over,
    props: {
      onDragOver: (e: React.DragEvent) => {
        if (!accepts(e)) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = e.dataTransfer.types.includes(CARD_DRAG_TYPE) ? "move" : "copy";
        setOver(true);
      },
      onDragLeave: () => setOver(false),
      onDrop: async (e: React.DragEvent) => {
        setOver(false);
        const cards = e.dataTransfer.getData(CARD_DRAG_TYPE);
        if (cards) {
          e.preventDefault();
          const ids = JSON.parse(cards) as string[];
          const count = ids.length === 1 ? "this link" : `${ids.length} links`;
          const ok = await confirm({
            title: `Move ${count} to ${label}?`,
            action: "Move",
          });
          if (!ok) return;
          const res = await moveLinks(ids, collectionId);
          if (!res.ok) return toast.error(res.error);
          emit("markly:moved", { ids, collectionId });
          toast(`Moved ${ids.length === 1 ? "1 link" : `${ids.length} links`} to ${label}`);
          router.refresh();
          return;
        }
        const links = extractLinks({
          uriList: e.dataTransfer.getData("text/uri-list"),
          text: e.dataTransfer.getData("text/plain"),
          html: e.dataTransfer.getData("text/html"),
        });
        if (links.length) {
          e.preventDefault();
          emit("markly:save", { urls: links.map((l) => l.url), collectionId });
        }
      },
    },
  };
}

function NavRow({
  href,
  icon,
  label,
  count,
  active,
  collectionId,
  rail,
  menu,
  onNavigate,
}: {
  href: string;
  icon: React.ReactNode;
  label: string;
  count?: number;
  active: boolean;
  collectionId: string | null | "all";
  rail?: boolean;
  menu?: React.ReactNode;
  onNavigate?: () => void;
}) {
  const { hovered } = useShell();
  const router = useRouter();
  const drop = useDropTarget(collectionId === "all" ? null : collectionId, label);
  // Inside the phone/tablet sheet: close it first, then navigate once its Back-button history entry is gone.
  // (Closing on click while the Link navigated made the sheet's history cleanup undo the navigation.)
  const navigate = (e: React.MouseEvent<HTMLAnchorElement>) => {
    if (!onNavigate || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    afterOverlayCloses(() => router.push(href));
    onNavigate();
  };
  const isDropTarget = collectionId !== "all";
  return (
    // Pointer-only drop target and hover-paste target; the link inside is the keyboard control.
    <div
      className={cn(
        "group/row relative flex items-center rounded-lg transition-colors",
        active
          ? "bg-accent text-foreground"
          : "text-muted-foreground can-hover:hover:bg-accent/60 can-hover:hover:text-foreground",
        drop.over && "ring-2 ring-marker bg-accent",
      )}
      // Hover-to-paste is for real mice only: touch taps emit a hover that never ends.
      onPointerEnter={(e) => {
        if (isDropTarget && e.pointerType === "mouse") hovered.current = collectionId;
      }}
      onPointerLeave={() => {
        hovered.current = null;
      }}
      {...(isDropTarget ? drop.props : {})}
    >
      {active && <span aria-hidden className="absolute inset-y-1.5 left-0 w-[3px] rounded-full bg-foreground" />}
      <Link
        href={href}
        onClick={navigate}
        aria-current={active ? "page" : undefined}
        title={rail ? label : undefined}
        className={cn(
          "flex min-w-0 flex-1 items-center gap-2.5 rounded-lg py-2 pl-3 pr-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring touch:py-3",
          active && "font-semibold",
          rail && "justify-center px-0",
        )}
      >
        <span className="flex size-5 shrink-0 items-center justify-center text-base leading-none">{icon}</span>
        {rail ? <span className="sr-only">{label}</span> : <span className="truncate">{label}</span>}
        {!rail && count !== undefined && (
          <span className="ml-auto tabular-nums text-xs text-muted-foreground">{count}</span>
        )}
      </Link>
      {!rail && menu}
    </div>
  );
}

function CollectionMenu({ collection, first, last }: { collection: CollectionDTO; first: boolean; last: boolean }) {
  const router = useRouter();
  const pathname = usePathname();
  const [renaming, setRenaming] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [name, setName] = useState(collection.name);
  const [pending, startTransition] = useTransition();

  const doRename = () =>
    startTransition(async () => {
      const res = await renameCollection(collection.id, name);
      if (!res.ok) return void toast.error(res.error);
      toast(`Renamed to ${name.trim()}`);
      setRenaming(false);
      router.refresh();
    });
  const doDelete = () =>
    startTransition(async () => {
      const res = await deleteCollection(collection.id);
      if (!res.ok) return void toast.error(res.error);
      toast(`Deleted ${collection.name}. Its links are in Inbox.`);
      // Navigate only after the dialog's Back-button history entry is gone (lib/client/overlay-history.ts).
      afterOverlayCloses(() => {
        if (pathname === scopeHref(collection.id)) router.push("/inbox");
        router.refresh();
      });
      setConfirming(false);
    });
  const doMove = (dir: "up" | "down") =>
    startTransition(async () => {
      const res = await moveCollection(collection.id, dir);
      if (!res.ok) toast.error(res.error);
      router.refresh();
    });

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label={`Options for ${collection.name}`}
              className="mr-1 shrink-0 opacity-100 can-hover:opacity-0 can-hover:group-hover/row:opacity-100 can-hover:focus-visible:opacity-100 data-popup-open:opacity-100"
            />
          }
        >
          <MoreHorizontal />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-44">
          <DropdownMenuItem onClick={() => setRenaming(true)}>
            <Pencil /> Rename
          </DropdownMenuItem>
          <DropdownMenuItem disabled={first || pending} onClick={() => doMove("up")}>
            <ArrowUp /> Move up
          </DropdownMenuItem>
          <DropdownMenuItem disabled={last || pending} onClick={() => doMove("down")}>
            <ArrowDown /> Move down
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem variant="destructive" onClick={() => setConfirming(true)}>
            <Trash2 /> Delete
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      <Dialog open={renaming} onOpenChange={setRenaming}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader className="pr-8">
            <DialogTitle>Rename collection</DialogTitle>
          </DialogHeader>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              doRename();
            }}
            className="grid gap-4"
          >
            <input
              autoFocus
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={80}
              aria-label="Collection name"
              className="h-11 rounded-lg border border-input bg-background px-3 text-base outline-none focus-visible:ring-2 focus-visible:ring-ring"
            />
            <DialogFooter>
              <Button type="button" variant="ghost" onClick={() => setRenaming(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={pending || !name.trim()}>
                Rename
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={confirming} onOpenChange={setConfirming}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader className="pr-8">
            <DialogTitle>Delete {collection.name}?</DialogTitle>
            <DialogDescription>
              {collection.count === 0
                ? "The collection is empty."
                : `Its ${collection.count === 1 ? "link moves" : `${collection.count} links move`} to Inbox. No links are deleted.`}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setConfirming(false)}>
              Cancel
            </Button>
            <Button variant="destructive" disabled={pending} onClick={doDelete}>
              Delete collection
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

function NewCollection() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [pending, startTransition] = useTransition();
  if (!open)
    return (
      <Button
        variant="ghost"
        className="w-full justify-start gap-2.5 px-3 text-muted-foreground"
        onClick={() => setOpen(true)}
      >
        <FolderPlus className="size-4" /> New collection
      </Button>
    );
  return (
    <form
      className="px-1"
      onSubmit={(e) => {
        e.preventDefault();
        startTransition(async () => {
          const res = await createCollection(name);
          if (!res.ok) return void toast.error(res.error);
          setName("");
          setOpen(false);
          router.push(scopeHref(res.data.id));
          router.refresh();
        });
      }}
    >
      <input
        autoFocus
        value={name}
        disabled={pending}
        onChange={(e) => setName(e.target.value)}
        onBlur={() => !name.trim() && setOpen(false)}
        onKeyDown={(e) => e.key === "Escape" && setOpen(false)}
        placeholder="Collection name"
        aria-label="New collection name"
        maxLength={80}
        className="h-10 w-full rounded-lg border border-input bg-background px-3 text-base outline-none focus-visible:ring-2 focus-visible:ring-ring touch:h-11"
      />
      <p className="mt-1 px-1 text-xs text-muted-foreground">Press Enter to create</p>
    </form>
  );
}

export function CollectionNav({ rail = false, onNavigate }: { rail?: boolean; onNavigate?: () => void }) {
  const { collections, counts } = useShell();
  const pathname = usePathname();
  return (
    <nav aria-label="Collections" className="flex flex-col gap-0.5">
      <NavRow
        href="/"
        icon={<LayoutGrid className="size-4" />}
        label="All links"
        count={counts.all}
        active={pathname === "/"}
        collectionId="all"
        rail={rail}
        onNavigate={onNavigate}
      />
      <NavRow
        href="/inbox"
        icon={<Inbox className="size-4" />}
        label="Inbox"
        count={counts.inbox}
        active={pathname === "/inbox"}
        collectionId={null}
        rail={rail}
        onNavigate={onNavigate}
      />
      <div className={cn("mb-1 mt-4 px-3 text-xs font-semibold text-muted-foreground", rail && "sr-only")}>
        Collections
      </div>
      {rail && <div className="mx-auto my-2 h-px w-6 bg-border" />}
      {collections.map((c, i) => (
        <NavRow
          key={c.id}
          href={scopeHref(c.id)}
          icon={c.emoji ?? <span className="font-condensed text-sm font-bold">{c.name.slice(0, 1).toUpperCase()}</span>}
          label={c.name}
          count={c.count}
          active={pathname === scopeHref(c.id)}
          collectionId={c.id}
          rail={rail}
          onNavigate={onNavigate}
          menu={<CollectionMenu collection={c} first={i === 0} last={i === collections.length - 1} />}
        />
      ))}
      {!rail && (
        <div className="mt-1">
          {collections.length === 0 && (
            <p className="px-3 pb-2 text-xs leading-relaxed text-muted-foreground">
              Make a collection for each kind of video, like Coding or Recipes.
            </p>
          )}
          <NewCollection />
        </div>
      )}
    </nav>
  );
}
