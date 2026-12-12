"use server";

import { redirect } from "next/navigation";
import { scopeHref } from "@/lib/client/scope";
import { saveLinks } from "./links";

/** Save button on /share. Server actions reject cross-site posts, so this is CSRF-safe. */
export async function saveSharedLinks(form: FormData) {
  const urls = form
    .getAll("url")
    .filter((v): v is string => typeof v === "string")
    .slice(0, 50);
  if (urls.length === 0) redirect("/inbox");
  const res = await saveLinks({ urls, collectionId: null });
  const first = res.ok ? res.data.find((r) => r.status === "saved" || r.status === "duplicate") : undefined;
  if (first && "link" in first) redirect(`${scopeHref(first.link.collectionId)}?highlight=${first.link.id}`);
  redirect("/inbox");
}
