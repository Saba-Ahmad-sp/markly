"use server";

import { redirect } from "next/navigation";
import { isSupabaseMode } from "@/lib/data/mode";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function signOut() {
  if (isSupabaseMode()) {
    const supabase = await createSupabaseServerClient();
    await supabase.auth.signOut();
  }
  redirect("/login");
}
