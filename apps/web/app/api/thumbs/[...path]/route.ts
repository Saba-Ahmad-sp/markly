import { readFile } from "node:fs/promises";
import path from "node:path";
import { dataDir } from "@/lib/data/local-store";
import { isSupabaseMode } from "@/lib/data/mode";

/** Serves thumbnails in local data mode. In Supabase mode they come from Storage. */
export async function GET(_req: Request, ctx: RouteContext<"/api/thumbs/[...path]">) {
  if (isSupabaseMode()) return new Response("Not found", { status: 404 });
  const { path: parts } = await ctx.params;
  const root = path.resolve(dataDir(), "thumbs");
  const file = path.resolve(root, ...parts);
  if (!file.startsWith(root + path.sep) || !file.endsWith(".webp")) {
    return new Response("Not found", { status: 404 });
  }
  try {
    const data = await readFile(file);
    return new Response(new Uint8Array(data), {
      headers: { "content-type": "image/webp", "cache-control": "public, max-age=31536000, immutable" },
    });
  } catch {
    return new Response("Not found", { status: 404 });
  }
}
