"use client";

import { ArrowLeft, KeyRound, Mail } from "lucide-react";
import { useRouter } from "next/navigation";
import Script from "next/script";
import { useTheme } from "next-themes";
import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { friendly, MIN_PASSWORD } from "@/lib/auth-messages";
import { safeNext } from "@/lib/safe-next";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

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

const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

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

const inputClass =
  "h-12 rounded-lg border border-input bg-card px-3 text-base outline-none focus-visible:ring-2 focus-visible:ring-ring";
const codeClass =
  "h-14 rounded-lg border border-input bg-card px-3 text-center text-3xl font-semibold tabular-nums tracking-[0.3em] outline-none focus-visible:ring-2 focus-visible:ring-ring";

type Step = "email" | "code" | "password" | "reset";

export function LoginForm({
  initialError,
  initialNotice = null,
  next,
  googleClientId,
}: {
  initialError: string | null;
  initialNotice?: string | null;
  next: string;
  googleClientId: string;
}) {
  const router = useRouter();
  const { resolvedTheme } = useTheme();
  const supabase = useRef(createSupabaseBrowserClient()).current;
  const [error, setError] = useState<string | null>(initialError ? friendly(initialError) : null);
  const [notice, setNotice] = useState<string | null>(initialNotice);
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [password2, setPassword2] = useState("");
  const [step, setStep] = useState<Step>("email");
  const [pending, startTransition] = useTransition();
  const [gisReady, setGisReady] = useState(false);
  const googleSlot = useRef<HTMLDivElement>(null);
  const formArea = useRef<HTMLDivElement>(null);
  const stepChanged = useRef(false);
  // verifyOtp(recovery) spends the code and signs in; a retry after a rejected password must skip it.
  const recoveryVerified = useRef(false);

  const done = useCallback(() => {
    router.replace(safeNext(next, window.location.origin));
    router.refresh();
  }, [next, router]);

  const go = (s: Step) => {
    setError(null);
    setNotice(null);
    setCode("");
    stepChanged.current = true;
    setStep(s);
  };

  // Keyboard and screen-reader users keep their place: after a step change, focus its first field.
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs when the step changes
  useEffect(() => {
    if (!stepChanged.current) return;
    stepChanged.current = false;
    formArea.current?.querySelector<HTMLInputElement>("input")?.focus();
  }, [step]);

  // ---------------------------------------------------------------- Google (One Tap + popup button)
  // Initialise and prompt at most once per page: React runs effects twice in dev and the script's onLoad can
  // race the effect. A second prompt (or a cancel right after the first) makes Google log FedCM errors.
  const prompted = useRef(false);
  const mounted = useRef(false);
  const initGoogle = useCallback(async () => {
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
      ux_mode: "popup",
      callback: async ({ credential }: { credential: string }) => {
        const { error: err } = await supabase.auth.signInWithIdToken({ provider: "google", token: credential, nonce });
        if (err) return setError(friendly(err.message));
        done();
      },
    });
    setGisReady(true);
    gid.prompt();
  }, [googleClientId, supabase, done]);

  useEffect(() => {
    mounted.current = true;
    if (window.google?.accounts.id) void initGoogle();
    return () => {
      mounted.current = false;
      // Cancel only on a real unmount (e.g. after email sign-in), not on React's dev re-run of this effect.
      setTimeout(() => {
        if (!mounted.current && prompted.current) window.google?.accounts.id.cancel();
      }, 0);
    };
  }, [initGoogle]);

  // Google's own button opens the account chooser in a popup ("Choose an account" or sign in to Google).
  useEffect(() => {
    const el = googleSlot.current;
    const gid = window.google?.accounts.id;
    if (!gisReady || !el || !gid || step !== "email") return;
    el.replaceChildren();
    gid.renderButton(el, {
      type: "standard",
      theme: resolvedTheme === "dark" ? "filled_black" : "outline",
      size: "large",
      text: "continue_with",
      shape: "rectangular",
      logo_alignment: "center",
      width: Math.min(400, Math.max(240, Math.round(el.getBoundingClientRect().width))),
    });
  }, [gisReady, step, resolvedTheme]);

  // Fallback when Google's script can't load (blocked or offline): full-page OAuth redirect.
  const googleRedirect = () =>
    startTransition(async () => {
      const { error: err } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: { redirectTo: `${window.location.origin}/auth/callback?next=${encodeURIComponent(next)}` },
      });
      if (err) setError(friendly(err.message));
    });

  // ---------------------------------------------------------------- email code
  const cleanEmail = () => email.trim().toLowerCase();
  const checkEmail = () => {
    if (EMAIL_RE.test(cleanEmail())) return true;
    setError("Enter a full email address, like you@gmail.com.");
    return false;
  };

  const sendCode = () =>
    startTransition(async () => {
      setError(null);
      if (!checkEmail()) return;
      const { error: err } = await supabase.auth.signInWithOtp({
        email: cleanEmail(),
        options: { shouldCreateUser: true },
      });
      if (err) return setError(friendly(err.message));
      const resent = step === "code";
      go("code");
      if (resent) setNotice(`New code sent to ${cleanEmail()}.`);
    });

  const verify = () =>
    startTransition(async () => {
      setError(null);
      const { error: err } = await supabase.auth.verifyOtp({ email: cleanEmail(), token: code.trim(), type: "email" });
      if (err) return setError(friendly(err.message));
      done();
    });

  // ---------------------------------------------------------------- password
  const signInWithPassword = () =>
    startTransition(async () => {
      setError(null);
      if (!checkEmail()) return;
      const { error: err } = await supabase.auth.signInWithPassword({ email: cleanEmail(), password });
      if (err) return setError(friendly(err.message));
      done();
    });

  const sendReset = () =>
    startTransition(async () => {
      setError(null);
      if (!checkEmail()) return;
      const { error: err } = await supabase.auth.resetPasswordForEmail(cleanEmail());
      if (err) return setError(friendly(err.message));
      setPassword("");
      setPassword2("");
      recoveryVerified.current = false;
      go("reset");
      setNotice(`If ${cleanEmail()} has a Markly account, a reset code is on its way.`);
    });

  const resetPassword = () =>
    startTransition(async () => {
      setError(null);
      if (password.length < MIN_PASSWORD) return setError(`Use at least ${MIN_PASSWORD} characters.`);
      if (password !== password2) return setError("The two passwords don't match.");
      if (!recoveryVerified.current) {
        const { error: vErr } = await supabase.auth.verifyOtp({
          email: cleanEmail(),
          token: code.trim(),
          type: "recovery",
        });
        if (vErr) return setError(friendly(vErr.message));
        recoveryVerified.current = true;
      }
      const { error: uErr } = await supabase.auth.updateUser({ password });
      if (uErr) return setError(friendly(uErr.message));
      done();
    });

  const emailField = (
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
        className={inputClass}
      />
    </label>
  );

  const codeField = (label: string) => (
    <label className="grid gap-1.5 text-sm font-medium">
      {label}
      <input
        inputMode="numeric"
        autoComplete="one-time-code"
        pattern="[0-9]*"
        maxLength={10}
        value={code}
        onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
        className={codeClass}
      />
    </label>
  );

  const linkButton =
    "inline-flex min-h-11 items-center font-semibold underline decoration-foreground decoration-2 underline-offset-4 disabled:opacity-50";
  const backButton = (label: string, to: Step) => (
    <button
      type="button"
      className="inline-flex min-h-11 items-center gap-1 text-muted-foreground hover:text-foreground"
      onClick={() => go(to)}
    >
      <ArrowLeft className="size-3.5" /> {label}
    </button>
  );

  return (
    <div className="mt-8" ref={formArea}>
      {googleClientId && (
        <Script
          src="https://accounts.google.com/gsi/client"
          strategy="afterInteractive"
          onLoad={() => void initGoogle()}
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
      {notice && !error && (
        <p role="status" className="mb-5 rounded-lg border border-border bg-muted px-4 py-3 text-sm">
          {notice}
        </p>
      )}

      {step === "email" && (
        <>
          {googleClientId ? (
            <>
              {/* Google renders its own button here (popup account chooser). Ours shows until it's ready. */}
              <div
                ref={googleSlot}
                // Google's iframe is a light document; matching color-scheme keeps its background transparent.
                style={{ colorScheme: "light" }}
                className={gisReady ? "flex h-12 items-center justify-center" : "hidden"}
              />
              {!gisReady && (
                <Button
                  variant="outline"
                  size="lg"
                  className="h-12 w-full gap-3 text-base"
                  onClick={googleRedirect}
                  disabled={pending}
                >
                  <GoogleMark /> Continue with Google
                </Button>
              )}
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
            {emailField}
            <Button type="submit" size="lg" className="h-12 gap-2 text-base" disabled={pending}>
              <Mail className="size-4" /> {pending ? "Sending…" : "Email me a code"}
            </Button>
            <Button type="button" variant="ghost" className="h-11 gap-2" onClick={() => go("password")}>
              <KeyRound className="size-4" /> Sign in with a password instead
            </Button>
          </form>
        </>
      )}

      {step === "code" && (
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
          {codeField("Code")}
          <Button type="submit" size="lg" className="h-12 text-base" disabled={pending || code.length < 6}>
            {pending ? "Checking…" : "Sign in"}
          </Button>
          <div className="flex items-center justify-between text-sm">
            {backButton("Use another email", "email")}
            <button type="button" className={linkButton} onClick={sendCode} disabled={pending}>
              Send a new code
            </button>
          </div>
        </form>
      )}

      {step === "password" && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            signInWithPassword();
          }}
          className="grid gap-3"
        >
          {emailField}
          <label className="grid gap-1.5 text-sm font-medium">
            Password
            <input
              type="password"
              autoComplete="current-password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className={inputClass}
            />
          </label>
          <Button type="submit" size="lg" className="h-12 text-base" disabled={pending || !password}>
            {pending ? "Signing in…" : "Sign in"}
          </Button>
          <div className="flex items-center justify-between text-sm">
            {backButton("Use a code instead", "email")}
            <button type="button" className={linkButton} onClick={sendReset} disabled={pending}>
              Forgot password?
            </button>
          </div>
        </form>
      )}

      {step === "reset" && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            resetPassword();
          }}
          className="grid gap-3"
        >
          <p className="text-sm text-muted-foreground">
            Enter the reset code we emailed to <strong className="text-foreground">{email}</strong> and choose a new
            password.
          </p>
          {codeField("Reset code")}
          <label className="grid gap-1.5 text-sm font-medium">
            New password
            <input
              type="password"
              autoComplete="new-password"
              minLength={MIN_PASSWORD}
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className={inputClass}
            />
          </label>
          <label className="grid gap-1.5 text-sm font-medium">
            Repeat new password
            <input
              type="password"
              autoComplete="new-password"
              minLength={MIN_PASSWORD}
              required
              value={password2}
              onChange={(e) => setPassword2(e.target.value)}
              className={inputClass}
            />
          </label>
          <Button
            type="submit"
            size="lg"
            className="h-12 text-base"
            disabled={pending || code.length < 6 || !password || !password2}
          >
            {pending ? "Saving…" : "Save password and sign in"}
          </Button>
          <div className="flex items-center justify-between text-sm">
            {backButton("Back", "password")}
            <button type="button" className={linkButton} onClick={sendReset} disabled={pending}>
              Send a new code
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
