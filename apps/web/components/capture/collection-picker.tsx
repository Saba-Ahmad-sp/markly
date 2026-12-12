"use client";

import { Inbox, Plus } from "lucide-react";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { useShell } from "@/components/shell/shell-context";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { useIsPhone } from "@/hooks/use-media-query";
import { createCollection } from "@/lib/actions/collections";

/**
 * Pick a collection (or Inbox), with type-to-filter and inline "create".
 * Bottom sheet on phones, dialog elsewhere (PLAN.md §9a).
 */
export function CollectionPicker({
  open,
  title,
  description,
  excludeId,
  onPick,
  onClose,
}: {
  open: boolean;
  title: string;
  description: string;
  excludeId?: string | null;
  onPick: (collectionId: string | null, name: string) => void;
  onClose: () => void;
}) {
  const { collections } = useShell();
  const phone = useIsPhone();
  const [query, setQuery] = useState("");
  const [pending, startTransition] = useTransition();
  const exact = collections.some((c) => c.name.toLowerCase() === query.trim().toLowerCase());

  const pick = (id: string | null, name: string) => {
    setQuery("");
    onPick(id, name);
  };

  const body = (
    <Command className="rounded-none! bg-transparent p-0" loop>
      <CommandInput autoFocus value={query} onValueChange={setQuery} placeholder="Find or create a collection" />
      <CommandList className="max-h-[50dvh]">
        <CommandEmpty>No collection with that name.</CommandEmpty>
        <CommandGroup>
          {excludeId !== null && (
            <CommandItem value="Inbox" onSelect={() => pick(null, "Inbox")}>
              <Inbox /> Inbox
            </CommandItem>
          )}
          {collections
            .filter((c) => c.id !== excludeId)
            .map((c) => (
              <CommandItem key={c.id} value={c.name} onSelect={() => pick(c.id, c.name)}>
                <span className="flex size-4 items-center justify-center font-condensed text-xs font-bold">
                  {c.emoji ?? c.name.slice(0, 1).toUpperCase()}
                </span>
                {c.name}
                <span className="ml-auto text-xs text-muted-foreground tabular-nums">{c.count}</span>
              </CommandItem>
            ))}
        </CommandGroup>
        {query.trim() && !exact && (
          <CommandGroup>
            <CommandItem
              forceMount
              value={`create ${query}`}
              disabled={pending}
              onSelect={() =>
                startTransition(async () => {
                  const res = await createCollection(query);
                  if (!res.ok) return void toast.error(res.error);
                  pick(res.data.id, res.data.name);
                })
              }
            >
              <Plus /> Create “{query.trim()}”
            </CommandItem>
          </CommandGroup>
        )}
      </CommandList>
    </Command>
  );

  const close = (o: boolean) => {
    if (!o) {
      setQuery("");
      onClose();
    }
  };

  if (phone) {
    return (
      <Sheet open={open} onOpenChange={close}>
        <SheetContent side="bottom" className="pb-safe max-h-[85dvh] gap-0 rounded-t-xl p-0">
          <SheetHeader className="px-4 pt-4 pr-12 pb-1">
            <SheetTitle className="font-condensed text-lg">{title}</SheetTitle>
            <SheetDescription>{description}</SheetDescription>
          </SheetHeader>
          {body}
        </SheetContent>
      </Sheet>
    );
  }
  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogContent className="gap-0 overflow-hidden p-0 sm:max-w-md">
        <DialogHeader className="px-4 pt-4 pr-12 pb-2">
          <DialogTitle className="font-condensed text-lg">{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        {body}
      </DialogContent>
    </Dialog>
  );
}
