import { Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * "Continue with Google", built to Google's Sign in with Google branding guidelines: the full-colour "G",
 * Google's light/dark fills and 1px stroke, 12px | 10px | 12px padding around the logo and label. These
 * brand colours are the one allowed exception to Markly's token-only rule (AGENTS.md, design rules).
 * Ours instead of Google's iframe button: no flicker while it personalises, and we control spacing and
 * the loading state.
 */
export function GoogleMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={cn("size-5", className)} aria-hidden>
      <path
        fill="#4285F4"
        d="M23.5 12.3c0-.8-.1-1.6-.2-2.3H12v4.4h6.5a5.6 5.6 0 0 1-2.4 3.6v3h3.9c2.2-2.1 3.5-5.1 3.5-8.7z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.2 0 6-1.1 8-2.9l-3.9-3c-1.1.7-2.5 1.2-4.1 1.2-3.1 0-5.8-2.1-6.7-5H1.3v3.1A12 12 0 0 0 12 24z"
      />
      <path fill="#FBBC05" d="M5.3 14.3a7.2 7.2 0 0 1 0-4.6V6.6h-4a12 12 0 0 0 0 10.8z" />
      <path fill="#EA4335" d="M12 4.8c1.8 0 3.3.6 4.6 1.8l3.4-3.4A12 12 0 0 0 1.3 6.6l4 3.1c.9-2.9 3.6-4.9 6.7-4.9z" />
    </svg>
  );
}

export function GoogleButton({
  onClick,
  pending,
  disabled,
}: {
  onClick: () => void;
  pending: boolean;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled || pending}
      aria-busy={pending}
      className={cn(
        "relative flex h-12 w-full items-center justify-center gap-2.5 rounded-lg border px-3 text-[15px] font-medium transition-colors duration-150",
        // Google brand fills (light: #FFFFFF / #747775 / #1F1F1F, dark: #131314 / #8E918F / #E3E3E3)
        "border-[#747775] bg-white text-[#1F1F1F] hover:bg-[#F2F2F2]",
        "dark:border-[#8E918F] dark:bg-[#131314] dark:text-[#E3E3E3] dark:hover:bg-[#1E1F20]",
        "outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
        "disabled:cursor-default disabled:opacity-70",
      )}
      style={{ fontFamily: "Roboto, 'Segoe UI', Arial, sans-serif" }}
    >
      {pending ? <Loader2 className="size-5 animate-spin" aria-hidden /> : <GoogleMark />}
      <span>{pending ? "Waiting for Google…" : "Continue with Google"}</span>
    </button>
  );
}
