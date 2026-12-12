import { cn } from "@/lib/utils";

/** A frame with a play mark, underlined by a stroke of yellow marker. */
export function BrandMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" aria-hidden="true" className={cn("size-6", className)}>
      <rect x="3" y="6" width="26" height="18" rx="3" fill="none" stroke="currentColor" strokeWidth="2.4" />
      <path d="M13 11.5l7 3.5-7 3.5z" fill="currentColor" />
      <path d="M5 27.5c7 2.6 17 2 22.5-1.6" fill="none" stroke="var(--marker)" strokeWidth="3" strokeLinecap="round" />
    </svg>
  );
}

export function Brand({ className }: { className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-2 text-lg font-bold font-condensed tracking-tight", className)}>
      <BrandMark />
      Markly
    </span>
  );
}
