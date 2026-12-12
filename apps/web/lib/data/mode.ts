import "server-only";

/** Supabase mode switches on automatically when both public env vars are set. */
export function isSupabaseMode(): boolean {
  return Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY);
}

export const LOCAL_USER_ID = "00000000-0000-4000-8000-000000000001";

export function publicThumbUrl(path: string | null): string | null {
  if (!path) return null;
  if (isSupabaseMode()) {
    return `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/thumbnails/${path}`;
  }
  return `/api/thumbs/${path}`;
}
