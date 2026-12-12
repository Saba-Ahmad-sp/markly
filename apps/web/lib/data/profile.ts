const str = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : null);

/** Markly stores its own profile fields under markly_* keys so a Google sign-in can't overwrite them. */
export function profileFromMetadata(meta: Record<string, unknown>) {
  const name = str(meta.markly_name) ?? str(meta.full_name) ?? str(meta.name);
  const avatarUrl = meta.markly_avatar_removed
    ? null
    : (str(meta.markly_avatar) ?? str(meta.avatar_url) ?? str(meta.picture));
  return { name, avatarUrl };
}
