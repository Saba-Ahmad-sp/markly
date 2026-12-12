import type { Metadata } from "next";
import Link from "next/link";
import { LoginForm } from "@/components/auth/login-form";
import { LoginHero } from "@/components/auth/login-hero";
import { Brand } from "@/components/brand";
import { isSupabaseMode } from "@/lib/data/mode";
import { safeNext } from "@/lib/safe-next";

export const metadata: Metadata = { title: "Sign in" };

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  const params = await searchParams;
  const error = typeof params.error === "string" ? params.error : null;
  const next = safeNext(typeof params.next === "string" ? params.next : null);
  const notice = params.deleted === "1" ? "Your Markly account and everything in it was deleted." : null;

  return (
    <main className="grid min-h-dvh lg:grid-cols-[1.1fr_1fr]">
      {/* The light table: illustrated saved frames, one circled in marker */}
      <section aria-hidden className="relative hidden overflow-hidden bg-darkroom text-darkroom-ink lg:block">
        <LoginHero />
        <div className="absolute inset-x-0 bottom-0 bg-linear-to-t from-darkroom via-darkroom/95 to-transparent px-10 pt-32 pb-10">
          <p className="font-condensed text-5xl leading-[0.95] font-bold xl:text-6xl">
            Paste a link.
            <br />
            It lands where you are.
          </p>
          <p className="mt-4 max-w-md text-darkroom-ink/70">
            Every video and Short you save becomes a frame on your light table, sorted into collections.
          </p>
        </div>
      </section>

      <section className="flex flex-col px-6 py-10 sm:px-12">
        <Brand />
        <div className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center py-12">
          <h1 className="font-condensed text-4xl font-bold">Sign in to Markly</h1>
          {isSupabaseMode() ? (
            <LoginForm
              initialError={error}
              initialNotice={notice}
              next={next}
              googleClientId={process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID ?? ""}
              googlePopup={Boolean(process.env.GOOGLE_CLIENT_SECRET)}
            />
          ) : (
            <div className="mt-6 space-y-4 text-muted-foreground">
              <p>
                Markly is running in local data mode, so there's nothing to sign in to. Everything is stored on this PC.
              </p>
              <Link
                href="/"
                className="font-semibold text-foreground underline decoration-foreground decoration-2 underline-offset-4"
              >
                Open Markly
              </Link>
            </div>
          )}
        </div>
        {isSupabaseMode() && (
          <p className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
            <span>New here? Signing in creates your free account.</span>
            <Link href="/privacy" className="underline underline-offset-2 hover:text-foreground">
              Privacy
            </Link>
            <Link href="/terms" className="underline underline-offset-2 hover:text-foreground">
              Terms
            </Link>
          </p>
        )}
      </section>
    </main>
  );
}
