"use server";

import type { ActionResult } from "@markly/shared";
import { redirect } from "next/navigation";
import sharp from "sharp";
import { z } from "zod";
import { getSession, type Session } from "@/lib/data";
import { isSupabaseMode } from "@/lib/data/mode";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const LOCAL_MODE = "Accounts are switched off in local data mode.";
const GENERIC = "Something went wrong. Try again in a moment.";
const MAX_AVATAR_BYTES = 900 * 1024; // the browser shrinks photos first; this guards the server action limit
const AVATAR_SIZE = 256;

type Who = { ok: true; session: Session } | { ok: false; error: string };

async function signedInUser(): Promise<Who> {
  if (!isSupabaseMode()) return { ok: false, error: LOCAL_MODE };
  const session = await getSession();
  if (!session) return { ok: false, error: "Your session ended. Sign in again." };
  return { ok: true, session };
}

const nameSchema = z
  .string()
  .trim()
  .min(1, "Enter a name, or leave the old one.")
  .max(60, "Keep the name under 60 characters.");

export async function updateName(raw: unknown): Promise<ActionResult<{ name: string }>> {
  const who = await signedInUser();
  if (!who.ok) return who;
  const parsed = nameSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Check the name." };
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.auth.updateUser({ data: { markly_name: parsed.data } });
  if (error) {
    console.error("updateName", error.message);
    return { ok: false, error: GENERIC };
  }
  return { ok: true, data: { name: parsed.data } };
}

/** Public URL prefix of the thumbnails bucket (Supabase mode only; accounts don't exist in local mode). */
const bucketBase = () => `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/thumbnails/`;

/** Our own avatar files live in the thumbnails bucket under `<userId>/avatar-*.webp`. */
function ownAvatarPath(url: string | null, userId: string): string | null {
  if (!url?.startsWith(`${bucketBase()}${userId}/avatar-`)) return null;
  const path = url.slice(bucketBase().length);
  return /^[0-9a-f-]{36}\/avatar-\d+\.webp$/.test(path) ? path : null;
}

export async function uploadAvatar(form: FormData): Promise<ActionResult<{ avatarUrl: string }>> {
  const who = await signedInUser();
  if (!who.ok) return who;
  const file = form.get("avatar");
  if (!(file instanceof File) || file.size === 0) return { ok: false, error: "Choose a photo first." };
  if (file.size > MAX_AVATAR_BYTES) return { ok: false, error: "That photo is too large. Try a smaller one." };

  let webp: Buffer;
  try {
    webp = await sharp(Buffer.from(await file.arrayBuffer()), { limitInputPixels: 40_000_000 })
      .rotate()
      .resize(AVATAR_SIZE, AVATAR_SIZE, { fit: "cover", position: "attention" })
      .webp({ quality: 85 })
      .toBuffer();
  } catch {
    return { ok: false, error: "That file isn't a photo Markly can read. Use a JPG, PNG or WebP." };
  }

  const { userId, avatarUrl: previous } = who.session;
  const path = `${userId}/avatar-${Date.now()}.webp`;
  const admin = createSupabaseAdminClient();
  const { error: upErr } = await admin.storage
    .from("thumbnails")
    .upload(path, webp, { contentType: "image/webp", upsert: false, cacheControl: "31536000" });
  if (upErr) {
    console.error("uploadAvatar", upErr.message);
    return { ok: false, error: "Couldn't upload the photo. Try again." };
  }
  const avatarUrl = `${bucketBase()}${path}`;
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.auth.updateUser({
    data: { markly_avatar: avatarUrl, markly_avatar_removed: false },
  });
  if (error) {
    await admin.storage.from("thumbnails").remove([path]);
    console.error("uploadAvatar metadata", error.message);
    return { ok: false, error: GENERIC };
  }
  const old = ownAvatarPath(previous, userId);
  if (old) await admin.storage.from("thumbnails").remove([old]);
  return { ok: true, data: { avatarUrl } };
}

export async function removeAvatar(): Promise<ActionResult<null>> {
  const who = await signedInUser();
  if (!who.ok) return who;
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.auth.updateUser({ data: { markly_avatar: null, markly_avatar_removed: true } });
  if (error) {
    console.error("removeAvatar", error.message);
    return { ok: false, error: GENERIC };
  }
  const old = ownAvatarPath(who.session.avatarUrl, who.session.userId);
  if (old) await createSupabaseAdminClient().storage.from("thumbnails").remove([old]);
  return { ok: true, data: null };
}

/** Signs this account out on every device (revokes all refresh tokens). */
export async function signOutEverywhere(): Promise<ActionResult<null>> {
  const who = await signedInUser();
  if (!who.ok) return who;
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.auth.signOut({ scope: "global" });
  if (error) {
    console.error("signOutEverywhere", error.message);
    return { ok: false, error: GENERIC };
  }
  redirect("/login");
}

/** Best-effort removal of every file under `<userId>/` in the thumbnails bucket (bounded, never throws). */
async function purgeUserFiles(userId: string) {
  const bucket = createSupabaseAdminClient().storage.from("thumbnails");
  for (let pass = 0; pass < 20; pass++) {
    const { data, error } = await bucket.list(userId, { limit: 1000 });
    if (error || !data?.length) {
      if (error) console.error("purgeUserFiles list", error.message);
      return;
    }
    const { data: removed, error: rmErr } = await bucket.remove(data.map((f) => `${userId}/${f.name}`));
    if (rmErr || !removed?.length) {
      if (rmErr) console.error("purgeUserFiles remove", rmErr.message);
      return;
    }
  }
}

/**
 * Permanently deletes the account. The auth user goes first, so collections and links cascade away with it
 * and no card is left pointing at a deleted thumbnail; then the user's files are purged (twice, to catch a
 * preview job that was still writing).
 */
export async function deleteAccount(): Promise<ActionResult<null>> {
  const who = await signedInUser();
  if (!who.ok) return who;
  const { userId } = who.session;
  const { error } = await createSupabaseAdminClient().auth.admin.deleteUser(userId);
  if (error) {
    console.error("deleteAccount", error.message);
    return { ok: false, error: "Couldn't delete the account. Nothing was removed; try again in a moment." };
  }
  await purgeUserFiles(userId);
  await purgeUserFiles(userId);
  const supabase = await createSupabaseServerClient();
  await supabase.auth.signOut({ scope: "local" });
  redirect("/login?deleted=1");
}
