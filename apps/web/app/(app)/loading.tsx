/**
 * Instant feedback while a board, collection or the Account page loads: the sidebar stays put and this
 * skeleton fills the content area until the server responds (Next.js shows it immediately on navigation).
 */
const TILES = [
  "aspect-video",
  "aspect-[9/16]",
  "aspect-video",
  "aspect-video",
  "aspect-[9/16]",
  "aspect-video",
  "aspect-video",
  "aspect-video",
  "aspect-[9/16]",
  "aspect-video",
];

export default function Loading() {
  return (
    <div className="mx-auto w-full max-w-[1680px] px-3 pb-32 sm:px-5 lg:px-8" aria-busy="true">
      <span className="sr-only" role="status">
        Loading…
      </span>
      <div className="pt-5 pb-4 md:pt-8 md:pb-6">
        <div className="hidden h-10 w-56 rounded-md bg-muted md:block lg:h-12" />
        <div className="mt-3 h-4 w-20 rounded bg-muted" />
        <div className="mt-6 flex gap-2">
          <div className="h-11 w-full max-w-md rounded-lg bg-muted" />
          <div className="hidden h-11 w-16 rounded-full bg-muted sm:block" />
          <div className="hidden h-11 w-20 rounded-full bg-muted sm:block" />
        </div>
      </div>
      <div className="columns-2 gap-3 sm:columns-3 lg:columns-4 xl:columns-5">
        {TILES.map((ratio, i) => (
          <div
            // biome-ignore lint/suspicious/noArrayIndexKey: static placeholder tiles
            key={i}
            className="mb-3 break-inside-avoid overflow-hidden rounded-md border border-border bg-card"
          >
            <div className={`relative ${ratio} bg-muted`}>
              <div className="shimmer absolute inset-0" />
            </div>
            <div className="space-y-2 p-3">
              <div className="h-3 w-4/5 rounded bg-muted" />
              <div className="h-3 w-2/5 rounded bg-muted" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
