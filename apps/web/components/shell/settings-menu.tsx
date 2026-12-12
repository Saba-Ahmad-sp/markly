"use client";

import { extractLinks } from "@markly/shared";
import { Bookmark, FileText, LogOut, Settings } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { signOut } from "@/lib/actions/auth";
import { emit } from "@/lib/client/events";
import { useShell } from "./shell-context";

const IMPORT_EVENT = "markly:whatsapp-import";
export const openWhatsAppImport = () => window.dispatchEvent(new Event(IMPORT_EVENT));

/** Hidden file picker for a WhatsApp chat export (.txt). Links go to Inbox via the review sheet. */
export function WhatsAppImport() {
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const open = () => input.current?.click();
    window.addEventListener(IMPORT_EVENT, open);
    return () => window.removeEventListener(IMPORT_EVENT, open);
  }, []);
  return (
    <input
      ref={input}
      type="file"
      accept=".txt,text/plain"
      className="hidden"
      aria-hidden
      tabIndex={-1}
      onChange={async (e) => {
        const file = e.target.files?.[0];
        e.target.value = "";
        if (!file) return;
        if (file.size > 20 * 1024 * 1024)
          return void toast.error("That file is over 20 MB. Export the chat without media.");
        const links = extractLinks({ text: await file.text() });
        if (links.length === 0) return void toast("No links found in that chat export.");
        emit("markly:save", { urls: links.map((l) => l.url), collectionId: null });
      }}
    />
  );
}

export function SettingsMenu({ side = "bottom" }: { side?: "top" | "bottom" | "right" }) {
  const { mode, email } = useShell();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button variant="ghost" size="icon" aria-label="Settings and more" />}>
        <Settings />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" side={side} className="w-60">
        <DropdownMenuGroup>
          <DropdownMenuLabel className="truncate">
            {mode === "local" ? "Local data mode (this PC only)" : (email ?? "Signed in")}
          </DropdownMenuLabel>
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuItem onClick={openWhatsAppImport}>
          <FileText /> Import a WhatsApp chat
        </DropdownMenuItem>
        <DropdownMenuItem render={<Link href="/bookmarklet" />}>
          <Bookmark /> Save from any website
        </DropdownMenuItem>
        {mode === "supabase" && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={() => signOut()}>
              <LogOut /> Sign out
            </DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
