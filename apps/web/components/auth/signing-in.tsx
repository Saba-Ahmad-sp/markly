import { BrandMark } from "@/components/brand";

/**
 * Shown from the moment a sign-in succeeds until the board loads, so the page never looks idle while it
 * redirects. Calm, not flashy: the brand mark, one line of text and a slim indeterminate bar.
 */
export function SigningIn({ label = "Signing you in…" }: { label?: string }) {
  return (
    <div role="status" aria-live="polite" className="mt-10 flex flex-col items-start gap-5">
      <span className="grid size-14 place-items-center rounded-xl bg-muted">
        <BrandMark className="size-8 text-foreground" />
      </span>
      <div>
        <p className="font-condensed text-2xl font-bold">{label}</p>
        <p className="mt-1 text-sm text-muted-foreground">Opening your light table.</p>
      </div>
      <span aria-hidden className="relative block h-1 w-full max-w-sm overflow-hidden rounded-full bg-muted">
        <span className="signing-bar absolute inset-y-0 left-0 w-1/3 rounded-full bg-foreground/70" />
      </span>
    </div>
  );
}
