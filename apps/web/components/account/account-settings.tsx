"use client";

import { Camera, KeyRound, LogOut, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import { confirm } from "@/components/confirm-dialog";
import { Button } from "@/components/ui/button";
import { UserAvatar } from "@/components/user-avatar";
import { deleteAccount, removeAvatar, signOutEverywhere, updateName, uploadAvatar } from "@/lib/actions/account";
import { friendly, MIN_PASSWORD } from "@/lib/auth-messages";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

const inputClass =
  "h-11 w-full rounded-lg border border-input bg-card px-3 text-base outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60";

const MAX_UPLOAD_BYTES = 900 * 1024;

/** Runs a server action; a thrown error (network drop, size limit) becomes a plain toast, not a crash. */
async function safely<T>(fn: () => Promise<T>): Promise<T | null> {
  try {
    return await fn();
  } catch (e) {
    // redirect() from a server action must keep propagating.
    if (e && typeof e === "object" && "digest" in e && String((e as { digest: unknown }).digest).startsWith("NEXT_"))
      throw e;
    toast.error("Couldn't reach Markly. Check your connection and try again.");
    return null;
  }
}

const PROVIDER_LABEL: Record<string, string> = { google: "Google", email: "Email" };

/** Shrinks a photo in the browser (max 512px WebP) so uploads stay small and fast. */
async function shrinkImage(file: File): Promise<File> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, 512 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext("2d")?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/webp", 0.9));
  if (!blob) throw new Error("encode");
  return new File([blob], "avatar.webp", { type: "image/webp" });
}

function Section({ title, description, children }: { title: string; description: string; children: React.ReactNode }) {
  return (
    <section className="grid gap-4 border-t border-border py-8 md:grid-cols-[13rem_minmax(0,1fr)] md:gap-10">
      <div>
        <h2 className="font-condensed text-xl font-bold">{title}</h2>
        <p className="mt-1 text-sm text-muted-foreground">{description}</p>
      </div>
      <div className="min-w-0">{children}</div>
    </section>
  );
}

export function AccountSettings({
  email,
  name: initialName,
  avatarUrl: initialAvatar,
  providers,
}: {
  email: string | null;
  name: string | null;
  avatarUrl: string | null;
  providers: string[];
}) {
  const router = useRouter();
  // Created on first use, not during render: keeps server rendering free of browser-only setup.
  const client = useRef<ReturnType<typeof createSupabaseBrowserClient> | null>(null);
  const supabase = () => {
    client.current ??= createSupabaseBrowserClient();
    return client.current;
  };
  const fileInput = useRef<HTMLInputElement>(null);
  const [name, setName] = useState(initialName ?? "");
  const [savedName, setSavedName] = useState(initialName ?? "");
  const [avatar, setAvatar] = useState(initialAvatar);
  const [pending, startTransition] = useTransition();

  // password change: idle → code sent → saved
  const [pwStep, setPwStep] = useState<"idle" | "code">("idle");
  const [code, setCode] = useState("");
  const [pw, setPw] = useState("");
  const [pw2, setPw2] = useState("");
  const [pwError, setPwError] = useState<string | null>(null);

  const saveName = () =>
    startTransition(async () => {
      const res = await safely(() => updateName(name));
      if (!res) return;
      if (!res.ok) return void toast.error(res.error);
      setSavedName(res.data.name);
      setName(res.data.name);
      toast("Name saved");
      router.refresh();
    });

  const pickPhoto = (file: File | undefined) => {
    if (!file) return;
    if (!file.type.startsWith("image/")) return void toast.error("Choose a photo (JPG, PNG or WebP).");
    startTransition(async () => {
      let small: File;
      try {
        small = await shrinkImage(file);
      } catch {
        return void toast.error("This browser can't read that photo. Try a JPG or PNG.");
      }
      if (small.size > MAX_UPLOAD_BYTES) return void toast.error("That photo is too large. Try a smaller one.");
      const form = new FormData();
      form.set("avatar", small);
      const res = await safely(() => uploadAvatar(form));
      if (!res) return;
      if (!res.ok) return void toast.error(res.error);
      toast(avatar ? "Photo changed" : "Photo added");
      setAvatar(res.data.avatarUrl);
      router.refresh();
    });
  };

  const dropPhoto = () =>
    startTransition(async () => {
      const ok = await confirm({ title: "Remove your photo?", action: "Remove photo", destructive: true });
      if (!ok) return;
      const res = await safely(() => removeAvatar());
      if (!res) return;
      if (!res.ok) return void toast.error(res.error);
      setAvatar(null);
      toast("Photo removed");
      router.refresh();
    });

  const sendPasswordCode = () =>
    startTransition(async () => {
      setPwError(null);
      const { error } = await supabase().auth.reauthenticate();
      if (error) return setPwError(friendly(error.message));
      setCode("");
      setPw("");
      setPw2("");
      setPwStep("code");
      toast(`Code sent to ${email ?? "your email"}`);
    });

  const savePassword = () =>
    startTransition(async () => {
      setPwError(null);
      if (pw.length < MIN_PASSWORD) return setPwError(`Use at least ${MIN_PASSWORD} characters.`);
      if (pw !== pw2) return setPwError("The two passwords don't match.");
      const { error } = await supabase().auth.updateUser({ password: pw, nonce: code.trim() });
      if (error) return setPwError(friendly(error.message));
      setPwStep("idle");
      setPw("");
      setPw2("");
      setCode("");
      toast("Password saved. You can now sign in with it.");
    });

  const everywhere = () =>
    startTransition(async () => {
      const ok = await confirm({
        title: "Sign out on every device?",
        description: "Markly signs out here and on every other phone or computer. You'll need to sign in again.",
        action: "Sign out everywhere",
      });
      if (!ok) return;
      const res = await safely(() => signOutEverywhere());
      if (res && !res.ok) toast.error(res.error);
    });

  const remove = () =>
    startTransition(async () => {
      const ok = await confirm({
        title: "Delete your Markly account?",
        description:
          "Every collection, saved link and thumbnail is deleted for good, and you're signed out. This can't be undone.",
        action: "Delete account",
        destructive: true,
      });
      if (!ok) return;
      const res = await safely(() => deleteAccount());
      if (res && !res.ok) toast.error(res.error);
    });

  return (
    <div className="mt-8">
      <Section title="Profile" description="Your name and photo appear in the sidebar menu.">
        <div className="flex items-center gap-4">
          <UserAvatar name={savedName || null} email={email} url={avatar} className="size-18 text-3xl" />
          <div className="flex flex-wrap gap-2">
            <Button
              variant="outline"
              className="h-11 gap-2"
              onClick={() => fileInput.current?.click()}
              disabled={pending}
            >
              <Camera className="size-4" /> {avatar ? "Change photo" : "Add a photo"}
            </Button>
            {avatar && (
              <Button variant="ghost" className="h-11" onClick={dropPhoto} disabled={pending}>
                Remove
              </Button>
            )}
            <input
              ref={fileInput}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              className="hidden"
              aria-hidden
              tabIndex={-1}
              onChange={(e) => {
                pickPhoto(e.target.files?.[0]);
                e.target.value = "";
              }}
            />
          </div>
        </div>

        <form
          className="mt-6 grid gap-1.5"
          onSubmit={(e) => {
            e.preventDefault();
            saveName();
          }}
        >
          <label htmlFor="account-name" className="text-sm font-medium">
            Name
          </label>
          <div className="flex gap-2">
            <input
              id="account-name"
              value={name}
              maxLength={60}
              autoComplete="name"
              onChange={(e) => setName(e.target.value)}
              placeholder="Your name"
              className={inputClass}
            />
            <Button type="submit" className="h-11" disabled={pending || !name.trim() || name.trim() === savedName}>
              Save
            </Button>
          </div>
        </form>

        <div className="mt-6 grid gap-1.5">
          <p className="text-sm font-medium">Email</p>
          <p className="truncate text-base">{email}</p>
          {providers.length > 0 && (
            <p className="text-sm text-muted-foreground">
              Signs in with {providers.map((p) => PROVIDER_LABEL[p] ?? p).join(" and ")}
            </p>
          )}
        </div>
      </Section>

      <Section
        title="Password"
        description="Optional. Set one to sign in with your email and a password. We email you a code first, so only you can change it."
      >
        {pwError && (
          <p
            role="alert"
            className="mb-4 rounded-lg border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm text-destructive"
          >
            {pwError}
          </p>
        )}
        {pwStep === "idle" ? (
          <Button variant="outline" className="h-11 gap-2" onClick={sendPasswordCode} disabled={pending}>
            <KeyRound className="size-4" /> {pending ? "Sending…" : "Set or change password"}
          </Button>
        ) : (
          <form
            className="grid max-w-sm gap-3"
            onSubmit={(e) => {
              e.preventDefault();
              savePassword();
            }}
          >
            <p className="text-sm text-muted-foreground">
              Enter the code we emailed to <strong className="text-foreground">{email}</strong>, then your new password.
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
                className={`${inputClass} text-center text-2xl font-semibold tabular-nums tracking-[0.3em]`}
              />
            </label>
            <label className="grid gap-1.5 text-sm font-medium">
              New password
              <input
                type="password"
                autoComplete="new-password"
                minLength={MIN_PASSWORD}
                value={pw}
                onChange={(e) => setPw(e.target.value)}
                className={inputClass}
              />
            </label>
            <label className="grid gap-1.5 text-sm font-medium">
              Repeat new password
              <input
                type="password"
                autoComplete="new-password"
                minLength={MIN_PASSWORD}
                value={pw2}
                onChange={(e) => setPw2(e.target.value)}
                className={inputClass}
              />
            </label>
            <div className="flex flex-wrap gap-2">
              <Button type="submit" className="h-11" disabled={pending || code.length < 6 || !pw || !pw2}>
                {pending ? "Saving…" : "Save password"}
              </Button>
              <Button
                type="button"
                variant="ghost"
                className="h-11"
                onClick={() => {
                  setPwStep("idle");
                  setPwError(null);
                }}
              >
                Cancel
              </Button>
              <Button type="button" variant="ghost" className="h-11" onClick={sendPasswordCode} disabled={pending}>
                Send a new code
              </Button>
            </div>
          </form>
        )}
      </Section>

      <Section title="Devices" description="Signed in on a phone or computer you don't use any more?">
        <Button variant="outline" className="h-11 gap-2" onClick={everywhere} disabled={pending}>
          <LogOut className="size-4" /> Sign out everywhere
        </Button>
      </Section>

      <Section title="Delete account" description="Removes your account and everything you've saved.">
        <Button variant="destructive" className="h-11 gap-2" onClick={remove} disabled={pending}>
          <Trash2 className="size-4" /> Delete account
        </Button>
      </Section>
    </div>
  );
}
