import "server-only";
import { createClient } from "@supabase/supabase-js";

/**
 * Secret-key client: bypasses RLS. Server-only, used by the background enricher and
 * the retry route. Every query made with it must filter by an explicit id or user.
 */
export function createSupabaseAdminClient() {
  const key = process.env.SUPABASE_SECRET_KEY;
  if (!key) throw new Error("SUPABASE_SECRET_KEY is not set");
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL as string, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
