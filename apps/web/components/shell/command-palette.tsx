"use client";

import { extractLinks } from "@markly/shared";
import { FileText, Inbox, LayoutGrid, Link2, MoonStar, Search, UserRound } from "lucide-react";
import { usePathname, useRouter } from "next/navigation";
import { useTheme } from "next-themes";
import { useEffect, useState } from "react";
import {
  Command,
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandShortcut,
} from "@/components/ui/command";
import { useIsPhone } from "@/hooks/use-media-query";
import { emit, isDialogOpen, isTypingTarget } from "@/lib/client/events";
import { afterOverlayCloses } from "@/lib/client/overlay-history";
import { scopeHref } from "@/lib/client/scope";
import { cn } from "@/lib/utils";
import { openWhatsAppImport } from "./settings-menu";
import { useShell } from "./shell-context";

const OPEN_EVENT = "markly:palette";
export const openCommandPalette = () => window.dispatchEvent(new Event(OPEN_EVENT));

export function CommandPalette() {
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState("");
  const router = useRouter();
  const pathname = usePathname();
  const { collections, mode } = useShell();
  const { resolvedTheme, setTheme } = useTheme();
  const phone = useIsPhone();

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen((o) => !o);
        return;
      }
      if (isTypingTarget(e.target) || e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === "/") {
        e.preventDefault();
        const search = document.querySelector<HTMLInputElement>('input[aria-label="Search links"]');
        if (search) search.focus();
        else setOpen(true);
      } else if (/^[1-9]$/.test(e.key) && !isDialogOpen()) {
        const target = collections[Number(e.key) - 1];
        if (target) router.push(scopeHref(target.id));
      }
    };
    const onOpen = () => setOpen(true);
    window.addEventListener("keydown", onKey);
    window.addEventListener(OPEN_EVENT, onOpen);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener(OPEN_EVENT, onOpen);
    };
  }, [collections, router]);

  const close = () => {
    setOpen(false);
    setValue("");
  };
  const go = (href: string) => {
    // Navigate only after the palette's history entry is gone, so Back returns to this page.
    afterOverlayCloses(() => router.push(href));
    close();
  };
  const links = extractLinks({ text: value });
  const query = value.trim();
  const searchBase = pathname.startsWith("/c/") || pathname === "/inbox" ? pathname : "/";

  return (
    <CommandDialog
      open={open}
      onOpenChange={(o) => (o ? setOpen(true) : close())}
      title="Search or jump"
      description="Search your links, jump to a collection, or paste a link to save it."
      className={cn(phone && "top-0 h-dvh max-w-full! rounded-none! sm:max-w-full")}
    >
      <Command className={cn(phone && "h-full")}>
        <CommandInput
          value={value}
          onValueChange={setValue}
          placeholder="Search, jump to a collection, or paste a link"
        />
        <CommandList className={cn(phone && "max-h-none flex-1")}>
          <CommandEmpty>Nothing matches. Press Enter to search your links.</CommandEmpty>
          {links.length > 0 && (
            <CommandGroup heading="Save">
              <CommandItem
                forceMount
                value={`save ${value}`}
                onSelect={() => {
                  emit("markly:save", { urls: links.map((l) => l.url) });
                  close();
                }}
              >
                <Link2 /> Save {links.length === 1 ? "this link" : `${links.length} links`} here
              </CommandItem>
            </CommandGroup>
          )}
          {query && links.length === 0 && (
            <CommandGroup heading="Search">
              <CommandItem
                forceMount
                value={`search ${query}`}
                onSelect={() => go(`${searchBase}?q=${encodeURIComponent(query)}`)}
              >
                <Search /> Search for “{query}”
              </CommandItem>
            </CommandGroup>
          )}
          <CommandGroup heading="Go to">
            <CommandItem value="All links" onSelect={() => go("/")}>
              <LayoutGrid /> All links
            </CommandItem>
            <CommandItem value="Inbox" onSelect={() => go("/inbox")}>
              <Inbox /> Inbox
            </CommandItem>
            {collections.map((c, i) => (
              <CommandItem key={c.id} value={`collection ${c.name}`} onSelect={() => go(scopeHref(c.id))}>
                <span className="flex size-4 items-center justify-center font-condensed text-xs font-bold">
                  {c.emoji ?? c.name.slice(0, 1).toUpperCase()}
                </span>
                {c.name}
                {i < 9 && <CommandShortcut>{i + 1}</CommandShortcut>}
              </CommandItem>
            ))}
          </CommandGroup>
          <CommandGroup heading="Actions">
            <CommandItem
              value="Switch theme dark light"
              onSelect={() => {
                setTheme(resolvedTheme === "dark" ? "light" : "dark");
                close();
              }}
            >
              <MoonStar /> Switch to {resolvedTheme === "dark" ? "light" : "dark"} mode
            </CommandItem>
            <CommandItem
              value="Import WhatsApp chat export"
              onSelect={() => {
                close();
                openWhatsAppImport();
              }}
            >
              <FileText /> Import a WhatsApp chat
            </CommandItem>
            <CommandItem value="Bookmarklet save from any website" onSelect={() => go("/bookmarklet")}>
              <Link2 /> Save from any website
            </CommandItem>
            {mode === "supabase" && (
              <CommandItem value="Account profile password photo" onSelect={() => go("/account")}>
                <UserRound /> Account
              </CommandItem>
            )}
          </CommandGroup>
        </CommandList>
      </Command>
    </CommandDialog>
  );
}
