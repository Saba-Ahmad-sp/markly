import type { Metadata } from "next";
import { headers } from "next/headers";
import { BookmarkletLink } from "@/components/bookmarklet-link";

export const metadata: Metadata = { title: "Save from any website" };

export default async function BookmarkletPage() {
  const h = await headers();
  const origin = `${h.get("x-forwarded-proto") ?? "http"}://${h.get("host") ?? "localhost:4317"}`;
  const code = `javascript:(()=>{window.open('${origin}/share?url='+encodeURIComponent(location.href)+'&title='+encodeURIComponent(document.title),'_blank','noopener')})()`;

  return (
    <div className="mx-auto flex max-w-2xl flex-col px-5 py-10 lg:py-16">
      <h1 className="font-condensed text-4xl font-bold">Save from any website</h1>
      <p className="mt-3 text-muted-foreground">
        Add a button to your browser's bookmarks bar. On any YouTube video or web page, click it and the page is saved
        to your Inbox.
      </p>

      <ol className="mt-8 space-y-6 touch:hidden">
        <li>
          <p className="font-semibold">1. Show your bookmarks bar</p>
          <p className="text-sm text-muted-foreground">In Chrome or Edge press Ctrl Shift B.</p>
        </li>
        <li>
          <p className="font-semibold">2. Drag this button onto the bar</p>
          <div className="mt-3">
            <BookmarkletLink href={code} />
          </div>
        </li>
        <li>
          <p className="font-semibold">3. Use it</p>
          <p className="text-sm text-muted-foreground">
            Open a video, click <strong>Save to Markly</strong> in the bar, and the card appears in your Inbox.
          </p>
        </li>
      </ol>

      <div className="mt-10 rounded-lg border border-border bg-card p-4 text-sm touch:order-first touch:mt-8">
        <p className="font-semibold">On Android</p>
        <p className="mt-1 text-muted-foreground">
          Open Markly in Chrome, choose <strong>Add to home screen</strong> (or Install), then use{" "}
          <strong>Share → Markly</strong> from YouTube, Instagram or any app.
        </p>
      </div>
    </div>
  );
}
