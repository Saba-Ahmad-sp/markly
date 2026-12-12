import "server-only";
import { cache } from "react";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { LocalEnrichStore, LocalRepo } from "./local-store";
import { isSupabaseMode, LOCAL_USER_ID } from "./mode";
import { SupabaseEnrichStore, SupabaseRepo } from "./supabase-store";
import type { EnrichStore, Repo } from "./types";

export interface Session {
  userId: string;
  email: string | null;
  mode: "local" | "supabase";
}

/** The signed-in user, verified with the auth server (never trusts the cookie alone). */
export const getSession = cache(async (): Promise<Session | null> => {
  if (!isSupabaseMode()) return { userId: LOCAL_USER_ID, email: null, mode: "local" };
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase.auth.getUser();
  if (!data.user) return null;
  return { userId: data.user.id, email: data.user.email ?? null, mode: "supabase" };
});

export class NotSignedInError extends Error {
  constructor() {
    super("Your session ended. Sign in again to keep saving links.");
  }
}

/** Data access scoped to the signed-in user. */
export const getRepo = cache(async (): Promise<Repo> => {
  const session = await getSession();
  if (!session) throw new NotSignedInError();
  if (session.mode === "local") return new LocalRepo(session.userId);
  return new SupabaseRepo(await createSupabaseServerClient(), session.userId);
});

export function getEnrichStore(): EnrichStore {
  return isSupabaseMode() ? new SupabaseEnrichStore() : new LocalEnrichStore();
}

export type { CollectionRow, LinkRow, ListQuery, Repo } from "./types";
