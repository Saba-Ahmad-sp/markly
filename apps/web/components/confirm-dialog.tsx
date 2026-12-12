"use client";

import { useSyncExternalStore } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

export type ConfirmOptions = {
  title: string;
  description?: string;
  /** Label of the confirm button: say what happens ("Delete link"), never "OK". */
  action: string;
  destructive?: boolean;
};

type Pending = ConfirmOptions & { resolve: (ok: boolean) => void };

// One dialog for the whole app: any client code can `await confirm(...)`.
let pending: Pending | null = null;
const listeners = new Set<() => void>();
const notify = () => {
  for (const l of listeners) l();
};

export function confirm(options: ConfirmOptions): Promise<boolean> {
  pending?.resolve(false);
  return new Promise((resolve) => {
    pending = { ...options, resolve };
    notify();
  });
}

function settle(ok: boolean) {
  const p = pending;
  pending = null;
  notify();
  p?.resolve(ok);
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

/** Mounted once in Providers. */
export function ConfirmHost() {
  const current = useSyncExternalStore(
    subscribe,
    () => pending,
    () => null,
  );
  return (
    <Dialog open={current !== null} onOpenChange={(open) => !open && settle(false)}>
      <DialogContent className="sm:max-w-sm" showCloseButton={false}>
        <DialogHeader>
          <DialogTitle>{current?.title}</DialogTitle>
          {current?.description && <DialogDescription>{current.description}</DialogDescription>}
        </DialogHeader>
        <DialogFooter>
          <Button variant="ghost" onClick={() => settle(false)}>
            Cancel
          </Button>
          <Button autoFocus variant={current?.destructive ? "destructive" : "default"} onClick={() => settle(true)}>
            {current?.action}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
