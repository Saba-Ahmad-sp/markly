"use client";

import { ArrowLeft, Mail } from "lucide-react";
import { useRouter } from "next/navigation";
import Script from "next/script";
import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { safeNext } from "@/lib/safe-next";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

/** Turns Supabase/Google errors into plain sentences that say what to do. */
function friendly(message: string): string {
  const m = message.toLowerCase();
  if (m.includes("invite list") || m.includes("database error"))
    return "This email isn't on the Markly invite list. Ask the owner to add it.";
  if (m.includes("expired") || (m.includes("invalid") && (m.includes("otp") || m.includes("token"))))
    return "That code has expired or is wrong. Send a new code and try again.";
  if (m.includes("rate limit") || m.includes("too many")) return "Too many attempts. Wait a minute, then try again.";
  if (m.includes("provider is not enabled")) return "Google sign-in isn't switched on yet. Use your email instead.";
  return message;
}

interface GoogleId {
  initialize(config: Record<string, unknown>): void;
  prompt(): void;
  renderButton(el: HTMLElement, opts: Record<string, unknown>): void;
  cancel(): void;
}
declare global {
  interface Window {
    google?: { accounts: { id: GoogleId } };
  }
}

async function sha256(text: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function GoogleMark() {
  return (
    <svg viewBox="0 0 24 24" className="size-5" aria-hidden>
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

export function LoginForm({
  initialError,
  next,
  googleClientId,
}: {
  initialError: string | null;
  next: string;
  googleClientId: string;
}) {
  const router = useRouter();
  const supabase = useRef(createSupabaseBrowserClient()).current;
  const [error, setError] = useState<string | null>(initialError ? friendly(initialError) : null);
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [step, setStep] = useState<"email" | "code">("email");
  const [pending, startTransition] = useTransition();

  const done = useCallback(() => {
    router.replace(safeNext(next, window.location.origin));
    router.refresh();
  }, [next, router]);

  // ---------------------------------------------------------------- Google One Tap (FedCM)
  // Prompt at most once per page: React runs effects twice in dev and the script's onLoad can race the
  // effect. A second prompt (or a cancel right after the first) makes Google log FedCM AbortError/NetworkError.
  const prompted = useRef(false);
  const mounted = useRef(false);
  const initOneTap = useCallback(async () => {
    const gid = window.google?.accounts.id;
    if (!gid || !googleClientId || prompted.current) return;
    prompted.current = true;
    const nonce = crypto.randomUUID();
    gid.initialize({
      client_id: googleClientId,
      nonce: await sha256(nonce),
      use_fedcm_for_prompt: true,
      itp_support: true,
      auto_select: false,
      context: "signin",
      callback: async ({ credential }: { credential: string }) => {
        const { error: err } = await supabase.auth.signInWithIdToken({ provider: "google", token: credential, nonce });
        if (err) return setError(friendly(err.message));
        done();
      },
    });
    gid.prompt();
  }, [googleClientId, supabase, done]);

  useEffect(() => {
    mounted.current = true;
    if (window.google?.accounts.id) void initOneTap();
    return () => {
      mounted.current = false;
      // Cancel only on a real unmount (e.g. after email sign-in), not on React's dev re-run of this effect.
      setTimeout(() => {
        if (!mounted.current && prompted.current) window.google?.accounts.id.cancel();
      }, 0);
    };
  }, [initOneTap]);

  const googleButton = () =>
    startTransition(async () => {
      const { error: err } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: { redirectTo: `${window.location.origin}/auth/callback?next=${encodeURIComponent(next)}` },
      });
      if (err) setError(friendly(err.message));
    });

  // ---------------------------------------------------------------- email code
  const sendCode = () =>
    startTransition(async () => {
      setError(null);
      const value = email.trim().toLowerCase();
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(value)) return setError("Enter a full email address, like you@gmail.com.");
      const { error: err } = await supabase.auth.signInWithOtp({ email: value, options: { shouldCreateUser: true } });
      if (err) return setError(friendly(err.message));
      setStep("code");
    });

  const verify = () =>
    startTransition(async () => {
      setError(null);
      const { error: err } = await supabase.auth.verifyOtp({
        email: email.trim().toLowerCase(),
        token: code.trim(),
        type: "email",
      });
      if (err) return setError(friendly(err.message));
      done();
    });

  return (
    <div className="mt-8">
      {googleClientId && (
        <Script
          src="https://accounts.google.com/gsi/client"
          strategy="afterInteractive"
          onLoad={() => void initOneTap()}
        />
      )}

      {error && (
        <p
          role="alert"
          className="mb-5 rounded-lg border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm text-destructive"
        >
          {error}
        </p>
      )}

      {step === "email" ? (
        <>
          {googleClientId ? (
            <>
              <Button
                variant="outline"
                size="lg"
                className="h-12 w-full gap-3 text-base"
                onClick={googleButton}
                disabled={pending}
              >
                <GoogleMark /> Continue with Google
              </Button>
              <div className="my-6 flex items-center gap-3 text-xs text-muted-foreground">
                <span className="h-px flex-1 bg-border" /> or use your email <span className="h-px flex-1 bg-border" />
              </div>
            </>
          ) : null}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              sendCode();
            }}
            className="grid gap-3"
          >
            <label className="grid gap-1.5 text-sm font-medium">
              Email
              <input
                type="email"
                autoComplete="email"
                inputMode="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@gmail.com"
                className="h-12 rounded-lg border border-input bg-card px-3 text-base outline-none focus-visible:ring-2 focus-visible:ring-ring"
              />
            </label>
            <Button type="submit" size="lg" className="h-12 gap-2 text-base" disabled={pending}>
              <Mail className="size-4" /> {pending ? "Sending…" : "Email me a code"}
            </Button>
          </form>
        </>
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            verify();
          }}
          className="grid gap-3"
        >
          <p className="text-sm text-muted-foreground">
            We sent a sign-in code to <strong className="text-foreground">{email}</strong>. It expires in 1 hour.
          </p>
          <label className="grid gap-1.5 text-sm font-medium">
            Code
            <input
              autoFocus
              inputMode="numeric"
              autoComplete="one-time-code"
              pattern="[0-9]*"
              maxLength={10}
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
              className="h-14 rounded-lg border border-input bg-card px-3 text-center font-condensed text-3xl font-bold tracking-[0.4em] outline-none focus-visible:ring-2 focus-visible:ring-ring"
              aria-describedby="code-help"
            />
          </label>
          <Button type="submit" size="lg" className="h-12 text-base" disabled={pending || code.length < 6}>
            {pending ? "Checking…" : "Sign in"}
          </Button>
          <div id="code-help" className="flex items-center justify-between text-sm">
            <button
              type="button"
              className="inline-flex items-center gap-1 text-muted-foreground hover:text-foreground"
              onClick={() => setStep("email")}
            >
              <ArrowLeft className="size-3.5" /> Use another email
            </button>
            <button
              type="button"
              className="font-semibold underline decoration-foreground decoration-2 underline-offset-4"
              onClick={sendCode}
              disabled={pending}
            >
              Send a new code
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
