import Link from "next/link";
import { Brand } from "@/components/brand";

/** Shared shell for the public privacy and terms pages: readable prose, no app chrome. */
export function LegalPage({ title, updated, children }: { title: string; updated: string; children: React.ReactNode }) {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-2xl flex-col px-5 py-10 sm:px-8">
      <Link href="/" className="self-start rounded-md">
        <Brand />
      </Link>
      <h1 className="mt-12 font-condensed text-4xl font-bold">{title}</h1>
      <p className="mt-2 text-sm text-muted-foreground">Last updated {updated}</p>
      <div className="mt-8 space-y-6 text-base leading-7 [&_h2]:mt-10 [&_h2]:font-condensed [&_h2]:text-2xl [&_h2]:font-bold [&_li]:ml-5 [&_li]:list-disc [&_ul]:space-y-2">
        {children}
      </div>
      <nav className="mt-16 flex gap-6 border-t border-border pt-6 text-sm text-muted-foreground">
        <Link href="/privacy" className="hover:text-foreground">
          Privacy
        </Link>
        <Link href="/terms" className="hover:text-foreground">
          Terms
        </Link>
        <Link href="/login" className="hover:text-foreground">
          Sign in
        </Link>
      </nav>
    </main>
  );
}
