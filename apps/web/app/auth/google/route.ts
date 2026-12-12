import { z } from "zod";
import { createSupabaseServerClient } from "@/lib/supabase/server";

/**
 * Google popup sign-in (Google Identity Services "code model").
 * The browser gets a one-time code from Google's account chooser popup and posts it here. We swap it for an
 * ID token with the client secret (server-only) and hand that to Supabase, which sets the session cookies.
 * The token URL is Google's fixed endpoint, never user input, so safeFetch isn't needed.
 */
const body = z.object({ code: z.string().min(10).max(2048) });
const tokenResponse = z.object({ id_token: z.string().min(20) });

export async function POST(req: Request) {
  // CSRF: Google's guide asks for this header on popup-mode posts; also require a same-origin request.
  const origin = req.headers.get("origin");
  if (req.headers.get("x-requested-with") !== "XmlHttpRequest" || !origin || origin !== new URL(req.url).origin) {
    return Response.json({ error: "Forbidden" }, { status: 403 });
  }
  const clientId = process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID;
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET;
  if (!clientId || !clientSecret) {
    return Response.json({ error: "Google sign-in isn't switched on yet. Use your email instead." }, { status: 503 });
  }

  const parsed = body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "Sign-in didn't finish. Try again." }, { status: 400 });

  let idToken: string;
  try {
    const res = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        code: parsed.data.code,
        client_id: clientId,
        client_secret: clientSecret,
        redirect_uri: "postmessage", // required value for codes from the popup flow
        grant_type: "authorization_code",
      }),
      signal: AbortSignal.timeout(10_000),
      cache: "no-store",
    });
    const json: unknown = await res.json();
    const token = tokenResponse.safeParse(json);
    if (!res.ok || !token.success) {
      console.error("google token exchange failed", res.status);
      return Response.json({ error: "Google didn't confirm the sign-in. Try again." }, { status: 400 });
    }
    idToken = token.data.id_token;
  } catch (e) {
    console.error("google token exchange error", e instanceof Error ? e.message : e);
    return Response.json({ error: "Couldn't reach Google. Check your connection and try again." }, { status: 502 });
  }

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.auth.signInWithIdToken({ provider: "google", token: idToken });
  if (error) return Response.json({ error: error.message }, { status: 400 });
  return Response.json({ ok: true });
}
