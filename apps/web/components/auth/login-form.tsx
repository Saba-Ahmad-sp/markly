"use client";

import { ArrowLeft, KeyRound, Loader2, Mail } from "lucide-react";
import { useRouter } from "next/navigation";
import Script from "next/script";
import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import { GoogleButton } from "@/components/auth/google-button";
import { SigningIn } from "@/components/auth/signing-in";
import { Button } from "@/components/ui/button";
import { friendly, MIN_PASSWORD } from "@/lib/auth-messages";
import { safeNext } from "@/lib/safe-next";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

interface CodeResponse {
  code?: string;
  error?: string;
}
interface CodeClient {
  requestCode(): void;
}
declare global {
  interface Window {
    google?: {
      accounts: {
        oauth2: {
          initCodeClient(config: {
            client_id: string;
            scope: string;
            ux_mode: "popup";
            select_account?: boolean;
            callback: (r: CodeResponse) => void;
            error_callback?: (e: { type: string }) => void;
          }): CodeClient;
        };
      };
    };
  }
}

const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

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
  googlePopup,
}: {
  initialError: string | null;
  initialNotice?: string | null;
  next: string;
  googleClientId: string;
  /** True when the server has the Google client secret, so the popup code flow can finish. */
  googlePopup: boolean;
}) {
  const router = useRouter();
  const supabase = useRef(createSupabaseBrowserClient()).current;
  const [error, setError] = useState<string | null>(initialError ? friendly(initialError) : null);
  const [notice, setNotice] = useState<string | null>(initialNotice);
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [password2, setPassword2] = useState("");
  const [step, setStep] = useState<Step>("email");
  const [pending, startTransition] = useTransition();
  const [googlePending, setGooglePending] = useState(false);
  // Set the moment a sign-in succeeds; the form gives way to a "Signing you in" panel until the board loads.
  const [signingIn, setSigningIn] = useState(false);
  const codeClient = useRef<CodeClient | null>(null);
  const formArea = useRef<HTMLDivElement>(null);
  const stepChanged = useRef(false);
  // verifyOtp(recovery) spends the code and signs in; a retry after a rejected password must skip it.
  const recoveryVerified = useRef(false);

  const done = useCallback(() => {
    setSigningIn(true);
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

  // ---------------------------------------------------------------- Google (popup, code model)
  // Our own button opens Google's account chooser ("Choose an account to continue to Markly") in a popup.
  // Google hands back a one-time code; /auth/google swaps it for an ID token and signs in with Supabase.
  const finishGoogle = useCallback(
    async (resp: CodeResponse) => {
      setGooglePending(false);
      if (!resp.code) {
        if (resp.error && resp.error !== "access_denied") setError("Google sign-in didn't finish. Try again.");
        return;
      }
      setError(null);
      setSigningIn(true);
      try {
        const res = await fetch("/auth/google", {
          method: "POST",
          headers: { "content-type": "application/json", "x-requested-with": "XmlHttpRequest" },
          body: JSON.stringify({ code: resp.code }),
        });
        const json = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
        if (!res.ok || !json.ok) throw new Error(json.error ?? "Google sign-in didn't finish. Try again.");
        done();
      } catch (e) {
        setSigningIn(false);
        setError(friendly(e instanceof Error ? e.message : String(e)));
      }
    },
    [done],
  );

  const initGoogle = useCallback(() => {
    const oauth2 = window.google?.accounts.oauth2;
    if (!oauth2 || !googleClientId || !googlePopup || codeClient.current) return;
    codeClient.current = oauth2.initCodeClient({
      client_id: googleClientId,
      scope: "openid email profile",
      ux_mode: "popup",
      select_account: true,
      callback: (r) => void finishGoogle(r),
      error_callback: (e) => {
        setGooglePending(false);
        if (e.type === "popup_failed_to_open")
          setError("Your browser blocked Google's window. Allow pop-ups, then try again.");
      },
    });
  }, [googleClientId, googlePopup, finishGoogle]);

  useEffect(() => {
    if (window.google?.accounts.oauth2) initGoogle();
  }, [initGoogle]);

  // Fallback when Google's script can't load (blocked or offline): full-page OAuth redirect.
  const googleRedirect = () =>
    startTransition(async () => {
      setGooglePending(true);
      const { error: err } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: { redirectTo: `${window.location.origin}/auth/callback?next=${encodeURIComponent(next)}` },
      });
      if (err) {
        setGooglePending(false);
        setError(friendly(err.message));
      }
    });

  const google = () => {
    setError(null);
    // Must run straight from the click so the browser allows the popup.
    if (codeClient.current) {
      setGooglePending(true);
      codeClient.current.requestCode();
    } else googleRedirect();
  };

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
        <Script src="https://accounts.google.com/gsi/client" strategy="afterInteractive" onLoad={initGoogle} />
      )}

      {signingIn ? (
        <SigningIn />
      ) : (
        <>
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
                  <GoogleButton onClick={google} pending={googlePending} disabled={pending} />
                  <div className="my-6 flex items-center gap-3 text-xs text-muted-foreground">
                    <span className="h-px flex-1 bg-border" /> or use your email{" "}
                    <span className="h-px flex-1 bg-border" />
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
                  {pending ? <Loader2 className="size-4 animate-spin" /> : <Mail className="size-4" />}{" "}
                  {pending ? "Sending…" : "Email me a code"}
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
              <Button type="submit" size="lg" className="h-12 gap-2 text-base" disabled={pending || code.length < 6}>
                {pending && <Loader2 className="size-4 animate-spin" />}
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
              <Button type="submit" size="lg" className="h-12 gap-2 text-base" disabled={pending || !password}>
                {pending && <Loader2 className="size-4 animate-spin" />}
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
                {pending && <Loader2 className="size-4 animate-spin" />}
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
        </>
      )}
    </div>
  );
}
