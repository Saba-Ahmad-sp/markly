import { extractLinks } from "@markly/shared";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { PlatformGlyph } from "@/components/board/platform-glyph";
import { Brand } from "@/components/brand";
import { Button } from "@/components/ui/button";
import { saveSharedLinks } from "@/lib/actions/share";
import { getSession } from "@/lib/data";

export const metadata: Metadata = { title: "Save link" };

/**
 * Bookmarklet target: /share?url=…&title=…
 * Visiting this page never saves anything by itself (a GET must not change data: other sites
 * could link here). The Save button posts a server action, which Next.js protects against
 * cross-site requests.
 */
export default async function SharePage({ searchParams }: PageProps<"/share">) {
  const params = await searchParams;
  const pick = (k: string) => (typeof params[k] === "string" ? (params[k] as string) : "");
  const session = await getSession();
  if (!session) {
    const back = `/share?url=${encodeURIComponent(pick("url"))}&text=${encodeURIComponent(pick("text"))}`;
    redirect(`/login?next=${encodeURIComponent(back)}`);
  }

  const links = extractLinks({ text: [pick("url"), pick("text")].join(" ") }).slice(0, 50);
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col px-6 py-10">
      <Brand />
      <div className="flex flex-1 flex-col justify-center">
        {links.length === 0 ? (
          <>
            <h1 className="font-condensed text-3xl font-bold">No link to save</h1>
            <p className="mt-2 text-muted-foreground">Open a video or page first, then use Save to Markly again.</p>
            <Button className="mt-6 self-start" render={<Link href="/" />} nativeButton={false}>
              Open Markly
            </Button>
          </>
        ) : (
          <form action={saveSharedLinks}>
            <h1 className="font-condensed text-3xl font-bold">
              Save {links.length === 1 ? "this link" : `${links.length} links`} to Inbox?
            </h1>
            {pick("title") && <p className="mt-2 line-clamp-2 text-muted-foreground">{pick("title")}</p>}
            <ul className="mt-6 divide-y divide-border rounded-lg border border-border bg-card">
              {links.map((l) => (
                <li key={l.dedupeKey} className="flex items-center gap-3 px-4 py-3 text-sm">
                  <PlatformGlyph platform={l.platform} className="size-4 shrink-0 text-muted-foreground" />
                  <span className="truncate">{l.normalizedUrl.replace(/^https:\/\/(www\.)?/, "")}</span>
                  <input type="hidden" name="url" value={l.url} />
                </li>
              ))}
            </ul>
            <div className="mt-6 flex gap-3">
              <Button type="submit" size="lg" className="h-12 flex-1 text-base" autoFocus>
                Save to Inbox
              </Button>
              <Button variant="ghost" size="lg" className="h-12" render={<Link href="/" />} nativeButton={false}>
                Cancel
              </Button>
            </div>
          </form>
        )}
      </div>
    </main>
  );
}
