import { extractLinks } from "@markly/shared";
import { NextResponse } from "next/server";
import { saveLinks } from "@/lib/actions/links";
import { scopeHref } from "@/lib/client/scope";
import { getSession } from "@/lib/data";

/**
 * Android share sheet (PWA share_target, method POST). One tap saves to Inbox.
 * CSRF: login cookies are SameSite=Lax, so other sites' POSTs arrive signed out; we also refuse
 * any request the browser marks as cross-site.
 */
export async function POST(request: Request) {
  const origin = new URL(request.url).origin;
  const site = request.headers.get("sec-fetch-site");
  if (site === "cross-site") return new Response("Forbidden", { status: 403 });

  const form = await request.formData();
  const text = ["url", "text", "title"]
    .map((k) => form.get(k))
    .filter((v) => typeof v === "string")
    .join(" ");
  const session = await getSession();
  if (!session) {
    return NextResponse.redirect(
      `${origin}/login?next=${encodeURIComponent(`/share?text=${encodeURIComponent(text)}`)}`,
      303,
    );
  }
  const links = extractLinks({ text }).slice(0, 50);
  if (links.length === 0) return NextResponse.redirect(`${origin}/inbox`, 303);
  const res = await saveLinks({ urls: links.map((l) => l.url), collectionId: null });
  const first = res.ok ? res.data.find((r) => r.status === "saved" || r.status === "duplicate") : undefined;
  const to = first && "link" in first ? `${scopeHref(first.link.collectionId)}?highlight=${first.link.id}` : "/inbox";
  return NextResponse.redirect(`${origin}${to}`, 303);
}
