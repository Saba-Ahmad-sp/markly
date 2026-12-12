import { Check } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * The login hero: a light table of saved frames. Every tile is an illustrated thumbnail (no stock images),
 * one is circled in marker (the duplicate highlight, the app's signature moment) and two frosted labels
 * say what Markly does. Decorative only: aria-hidden on the parent section.
 */

type Scene = "knife" | "city" | "code" | "wave" | "peak" | "mic" | "bowl" | "keys" | "sun";
type Tone = 1 | 2 | 3 | 4 | 5 | 6;
interface Frame {
  scene: Scene;
  tone: Tone;
  title: string;
  channel: string;
  time: string;
  short?: boolean;
  ring?: boolean;
  saved?: boolean;
}

const columns: Frame[][] = [
  [
    {
      scene: "knife",
      tone: 1,
      title: "Knife skills in 10 minutes",
      channel: "Home Cook Lab",
      time: "10:12",
      saved: true,
    },
    { scene: "wave", tone: 4, title: "Dawn surf, no talking", channel: "Saltwater", time: "0:48", short: true },
    { scene: "keys", tone: 6, title: "Learn this chord shape first", channel: "Keys at Night", time: "7:30" },
  ],
  [
    { scene: "city", tone: 2, title: "Tokyo night walk", channel: "Slow Cities", time: "0:59", short: true },
    { scene: "code", tone: 3, title: "CSS grid in 100 seconds", channel: "Frontend Notes", time: "1:40" },
    { scene: "bowl", tone: 1, title: "15-minute ramen", channel: "Home Cook Lab", time: "15:04" },
  ],
  [
    { scene: "peak", tone: 5, title: "Three days in the Dolomites", channel: "Far Trail", time: "18:22" },
    { scene: "code", tone: 3, title: "Build a link vault", channel: "Ship It Weekly", time: "24:51", ring: true },
    { scene: "mic", tone: 6, title: "Why we save and never watch", channel: "Slow Talk", time: "0:41", short: true },
  ],
  [
    { scene: "sun", tone: 4, title: "Golden hour settings", channel: "Pocket Photo", time: "6:05" },
    { scene: "bowl", tone: 2, title: "One-pan dal", channel: "Spice Shelf", time: "0:57", short: true },
    { scene: "peak", tone: 5, title: "Pack light for a week", channel: "Far Trail", time: "9:18" },
  ],
];

const toneBg: Record<Tone, string> = {
  1: "bg-frame-1",
  2: "bg-frame-2",
  3: "bg-frame-3",
  4: "bg-frame-4",
  5: "bg-frame-5",
  6: "bg-frame-6",
};

/** Simple flat drawings, drawn in currentColor so each tone tints them. */
function SceneArt({ scene }: { scene: Scene }) {
  const common = { fill: "none", stroke: "currentColor", strokeWidth: 3, strokeLinecap: "round" as const };
  switch (scene) {
    case "knife":
      return (
        <g>
          <rect x="18" y="40" width="64" height="16" rx="3" fill="currentColor" opacity="0.18" />
          <path d="M30 46 L66 36 L72 40 L36 52 Z" fill="currentColor" opacity="0.55" />
          <path d="M72 40 L84 37" {...common} opacity="0.8" />
          <circle cx="26" cy="30" r="5" fill="currentColor" opacity="0.4" />
          <circle cx="38" cy="26" r="4" fill="currentColor" opacity="0.3" />
        </g>
      );
    case "city":
      return (
        <g fill="currentColor">
          <rect x="10" y="40" width="12" height="40" opacity="0.5" />
          <rect x="26" y="26" width="14" height="54" opacity="0.65" />
          <rect x="44" y="34" width="10" height="46" opacity="0.45" />
          <rect x="58" y="18" width="16" height="62" opacity="0.7" />
          <rect x="78" y="44" width="12" height="36" opacity="0.5" />
          <circle cx="78" cy="10" r="4" opacity="0.6" />
        </g>
      );
    case "code":
      return (
        <g>
          <path d="M34 32 L22 46 L34 60" {...common} strokeWidth={4} opacity="0.75" />
          <path d="M66 32 L78 46 L66 60" {...common} strokeWidth={4} opacity="0.75" />
          <path d="M56 28 L44 64" {...common} strokeWidth={4} opacity="0.5" />
        </g>
      );
    case "wave":
      return (
        <g>
          <circle cx="50" cy="30" r="10" fill="currentColor" opacity="0.35" />
          <path d="M6 58 C20 46, 30 46, 44 58 S70 70, 94 54" {...common} strokeWidth={4} opacity="0.7" />
          <path d="M6 70 C22 60, 34 62, 48 70 S74 80, 94 68" {...common} opacity="0.45" />
        </g>
      );
    case "peak":
      return (
        <g fill="currentColor">
          <path d="M8 62 L36 26 L52 46 L64 34 L92 62 Z" opacity="0.6" />
          <path d="M36 26 L44 36 L40 38 L34 32 Z" opacity="0.9" />
          <circle cx="74" cy="20" r="6" opacity="0.4" />
        </g>
      );
    case "mic":
      return (
        <g>
          <rect x="40" y="18" width="20" height="34" rx="10" fill="currentColor" opacity="0.6" />
          <path d="M32 44 C32 60, 68 60, 68 44" {...common} opacity="0.6" />
          <path d="M50 60 L50 72" {...common} opacity="0.6" />
        </g>
      );
    case "bowl":
      return (
        <g>
          <path d="M20 44 L80 44 C78 62, 64 70, 50 70 C36 70, 22 62, 20 44 Z" fill="currentColor" opacity="0.6" />
          <path d="M40 38 C38 30, 44 28, 42 20" {...common} opacity="0.45" />
          <path d="M54 38 C52 30, 58 28, 56 20" {...common} opacity="0.45" />
          <path d="M66 26 L84 14" {...common} opacity="0.7" />
        </g>
      );
    case "keys":
      return (
        <g fill="currentColor">
          <rect x="14" y="30" width="72" height="36" rx="3" opacity="0.25" />
          {[22, 34, 52, 64, 76].map((x) => (
            <rect key={x} x={x - 3} y="30" width="7" height="20" opacity="0.75" />
          ))}
        </g>
      );
    case "sun":
      return (
        <g>
          <circle cx="50" cy="52" r="16" fill="currentColor" opacity="0.55" />
          <path d="M8 62 L92 62" {...common} opacity="0.6" />
          {[-60, -30, 0, 30, 60].map((a) => (
            <path
              key={a}
              d="M50 28 L50 20"
              {...common}
              opacity="0.45"
              transform={`rotate(${a} 50 52)`}
              strokeWidth={2.5}
            />
          ))}
        </g>
      );
  }
}

function HeroFrame({ frame }: { frame: Frame }) {
  return (
    <div className="relative">
      <div className="overflow-hidden rounded-md bg-darkroom-ink/5 ring-1 ring-darkroom-ink/10">
        <div
          className={cn("relative grid place-items-center text-frame-ink", toneBg[frame.tone])}
          style={{ aspectRatio: frame.short ? "9 / 16" : "16 / 9" }}
        >
          <svg viewBox="0 0 100 80" className="h-3/4 w-3/4" aria-hidden>
            <SceneArt scene={frame.scene} />
          </svg>
          {frame.short && (
            <span className="absolute top-1.5 left-1.5 rounded-md bg-darkroom/70 px-1.5 py-0.5 text-[10px] leading-none font-semibold text-darkroom-ink">
              Short
            </span>
          )}
          <span className="absolute right-1.5 bottom-1.5 rounded-md bg-darkroom/70 px-1.5 py-0.5 text-[10px] leading-none font-semibold text-darkroom-ink tabular-nums">
            {frame.time}
          </span>
        </div>
        <div className="px-2 pt-1.5 pb-2">
          <p className="truncate text-[11px] leading-4 font-semibold text-darkroom-ink/85">{frame.title}</p>
          <p className="truncate text-[10px] leading-3.5 text-darkroom-ink/45">{frame.channel}</p>
        </div>
      </div>

      {frame.ring && (
        <>
          <svg
            className="hero-ring pointer-events-none absolute -inset-3 z-10 h-[calc(100%+1.5rem)] w-[calc(100%+1.5rem)] overflow-visible"
            viewBox="0 0 100 100"
            preserveAspectRatio="none"
            aria-hidden
          >
            <path
              d="M86 14 C70 2, 26 2, 10 16 C-2 30, -2 72, 12 86 C28 99, 74 99, 90 86 C101 72, 101 30, 88 18 L82 24"
              fill="none"
              stroke="var(--marker)"
              strokeWidth="1.8"
              strokeLinecap="round"
              pathLength={1}
            />
          </svg>
          <GlassLabel className="hero-label -right-6 -bottom-10 [animation-delay:650ms]">
            Already saved. It's right here.
          </GlassLabel>
        </>
      )}
      {frame.saved && (
        <GlassLabel className="hero-label -right-12 -bottom-3 [animation-delay:650ms]">
          <Check className="size-3.5 shrink-0" strokeWidth={3} />
          Saved to Recipes
        </GlassLabel>
      )}
    </div>
  );
}

function GlassLabel({ className, children }: { className?: string; children: React.ReactNode }) {
  return (
    <span
      className={cn(
        "absolute z-10 inline-flex items-center gap-2 rounded-lg bg-darkroom-ink/10 px-3 py-2 text-xs font-semibold whitespace-nowrap text-darkroom-ink ring-1 ring-darkroom-ink/15 backdrop-blur-md",
        className,
      )}
    >
      {children}
    </span>
  );
}

export function LoginHero() {
  return (
    <div className="absolute inset-x-0 top-0 bottom-40 grid grid-cols-4 items-start gap-4 p-10 pt-12">
      {columns.map((col, i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: static decorative columns
        <div key={i} className={cn("grid gap-4", i % 2 === 1 && "pt-10")}>
          {col.map((frame) => (
            <HeroFrame key={frame.title} frame={frame} />
          ))}
        </div>
      ))}
    </div>
  );
}
