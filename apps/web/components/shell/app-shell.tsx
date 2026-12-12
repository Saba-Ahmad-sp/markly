"use client";

import type { CollectionDTO } from "@markly/shared";
import { ChevronDown, Menu, Moon, Search, Sun } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTheme } from "next-themes";
import { useRef, useState, useSyncExternalStore } from "react";
import { Brand, BrandMark } from "@/components/brand";
import { Button } from "@/components/ui/button";
import { Kbd } from "@/components/ui/kbd";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { scopeHref } from "@/lib/client/scope";
import { cn } from "@/lib/utils";
import { CollectionNav } from "./collection-nav";
import { CommandPalette, openCommandPalette } from "./command-palette";
import { SettingsMenu, WhatsAppImport } from "./settings-menu";
import { ShellProvider, useShell } from "./shell-context";

const noopSubscribe = () => () => {};
/** False during SSR and hydration, true after: avoids theme-dependent hydration mismatches. */
const useMounted = () =>
  useSyncExternalStore(
    noopSubscribe,
    () => true,
    () => false,
  );

function ThemeToggle({ className }: { className?: string }) {
  const { resolvedTheme, setTheme } = useTheme();
  const mounted = useMounted();
  const dark = mounted && resolvedTheme === "dark";
  return (
    <Button
      variant="ghost"
      size="icon"
      className={className}
      aria-label={mounted ? (dark ? "Switch to light mode" : "Switch to dark mode") : "Switch theme"}
      onClick={() => setTheme(resolvedTheme === "dark" ? "light" : "dark")}
    >
      <Sun className="hidden dark:block" />
      <Moon className="dark:hidden" />
    </Button>
  );
}

function useCurrentTitle(): string {
  const pathname = usePathname();
  const { collections } = useShell();
  if (pathname === "/") return "All links";
  if (pathname === "/inbox") return "Inbox";
  if (pathname === "/bookmarklet") return "Save from any website";
  if (pathname === "/account") return "Account";
  const match = collections.find((c) => scopeHref(c.id) === pathname);
  return match?.name ?? "Markly";
}

/** Laptop and desktop: full sidebar. */
function Sidebar() {
  return (
    <aside className="sticky top-0 hidden h-dvh w-60 shrink-0 flex-col border-r border-sidebar-border bg-sidebar lg:flex 2xl:w-66">
      <div className="flex h-16 items-center px-4">
        <Link href="/" className="rounded-md outline-none focus-visible:ring-2 focus-visible:ring-ring">
          <Brand />
        </Link>
      </div>
      <div className="flex-1 overflow-y-auto px-2 pb-4">
        <CollectionNav />
      </div>
      <div className="flex items-center gap-1 border-t border-sidebar-border px-2 py-2">
        <Button
          variant="ghost"
          className="min-w-0 flex-1 justify-start gap-2 text-muted-foreground"
          onClick={openCommandPalette}
        >
          <Search className="size-4" /> <span className="truncate">Search or jump</span>
          <Kbd className="ml-auto hidden 2xl:inline-flex">Ctrl K</Kbd>
        </Button>
        <ThemeToggle />
        <SettingsMenu side="top" />
      </div>
    </aside>
  );
}

/** Tablet: icon rail, expands into a full sheet. */
function Rail({ onExpand }: { onExpand: () => void }) {
  return (
    <aside className="sticky top-0 hidden h-dvh w-16 shrink-0 flex-col items-center border-r border-sidebar-border bg-sidebar py-3 md:flex lg:hidden">
      <Link
        href="/"
        aria-label="Markly home"
        className="mb-3 rounded-md p-1 outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <BrandMark />
      </Link>
      <Button variant="ghost" size="icon" aria-label="Show all collections" onClick={onExpand} className="mb-2">
        <Menu />
      </Button>
      <div className="w-full flex-1 overflow-y-auto px-2">
        <CollectionNav rail />
      </div>
      <Button variant="ghost" size="icon" aria-label="Search or jump" onClick={openCommandPalette}>
        <Search />
      </Button>
      <ThemeToggle />
      <SettingsMenu side="right" />
    </aside>
  );
}

/** Phone: top bar with a collection switcher. */
function TopBar({ onOpenCollections }: { onOpenCollections: () => void }) {
  const title = useCurrentTitle();
  return (
    <header className="pt-safe sticky top-0 z-30 border-b border-border bg-background/90 backdrop-blur-md md:hidden">
      <div className="flex h-14 items-center gap-1 px-2">
        <Link
          href="/"
          aria-label="Markly home"
          className="rounded-md p-2 outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <BrandMark />
        </Link>
        <button
          type="button"
          onClick={onOpenCollections}
          className="flex min-h-11 min-w-0 flex-1 items-center gap-1 rounded-lg px-2 text-left outline-none focus-visible:ring-2 focus-visible:ring-ring"
          aria-label={`${title}. Switch collection`}
        >
          <span className="truncate font-condensed text-lg font-bold">{title}</span>
          <ChevronDown className="size-4 shrink-0 text-muted-foreground" />
        </button>
        <Button variant="ghost" size="icon" aria-label="Search or jump" onClick={openCommandPalette}>
          <Search />
        </Button>
        <SettingsMenu />
      </div>
    </header>
  );
}

function ShellFrame({ children }: { children: React.ReactNode }) {
  const [sheet, setSheetState] = useState<"phone" | "tablet" | null>(null);
  // Remember which kind was opened so the closing animation keeps its direction.
  const [kind, setKind] = useState<"phone" | "tablet">("phone");
  const setSheet = (value: "phone" | "tablet" | null) => {
    if (value) setKind(value);
    setSheetState(value);
  };
  const close = () => setSheet(null);
  const sheetRef = useRef<HTMLDivElement>(null);
  // Any navigation (a collection tapped, one just created) closes the collections sheet.
  const pathname = usePathname();
  const [lastPath, setLastPath] = useState(pathname);
  const { hovered } = useShell();
  if (lastPath !== pathname) {
    setLastPath(pathname);
    setSheet(null);
    hovered.current = null;
  }
  return (
    <div className="flex min-h-dvh">
      <Sidebar />
      <Rail onExpand={() => setSheet("tablet")} />
      <div className="flex min-w-0 flex-1 flex-col">
        <TopBar onOpenCollections={() => setSheet("phone")} />
        <main className="min-w-0 flex-1">{children}</main>
      </div>

      <Sheet open={sheet !== null} onOpenChange={(open) => !open && close()}>
        <SheetContent
          ref={sheetRef}
          // Keyboard users land on the first link; touch and mouse focus the sheet itself (no stray focus ring).
          initialFocus={(type) => (type === "keyboard" ? true : sheetRef.current)}
          side={kind === "phone" ? "bottom" : "left"}
          className={cn("gap-0 p-0", kind === "phone" ? "pb-safe max-h-[85dvh] rounded-t-xl" : "w-72")}
        >
          <SheetHeader className="px-4 pt-4 pb-2">
            <SheetTitle className="font-condensed text-lg">Collections</SheetTitle>
          </SheetHeader>
          <div className="overflow-y-auto px-2 pt-1 pb-4">
            <CollectionNav onNavigate={close} />
          </div>
          {kind === "phone" && (
            <div className="flex items-center gap-2 border-t border-border px-3 py-2">
              <span className="text-sm text-muted-foreground">Theme</span>
              <ThemeToggle className="ml-auto" />
            </div>
          )}
        </SheetContent>
      </Sheet>
      <CommandPalette />
      <WhatsAppImport />
    </div>
  );
}

export function AppShell({
  collections,
  counts,
  mode,
  email,
  name,
  avatarUrl,
  children,
}: {
  collections: CollectionDTO[];
  counts: { all: number; inbox: number };
  mode: "local" | "supabase";
  email: string | null;
  name: string | null;
  avatarUrl: string | null;
  children: React.ReactNode;
}) {
  return (
    <ShellProvider value={{ collections, counts, mode, email, name, avatarUrl }}>
      <ShellFrame>{children}</ShellFrame>
    </ShellProvider>
  );
}
