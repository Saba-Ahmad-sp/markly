import { timingSafeEqual } from "node:crypto";
import { getEnrichStore } from "@/lib/data";
import { enrichMany, MAX_ATTEMPTS } from "@/lib/extract/enrich";

export const maxDuration = 60;

function authorized(req: Request): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  const given = Buffer.from(req.headers.get("authorization") ?? "");
  const expected = Buffer.from(`Bearer ${secret}`);
  return given.length === expected.length && timingSafeEqual(given, expected);
}

/** Retries links stuck in "pending" for more than 5 minutes (PLAN.md §4). */
export async function GET(req: Request) {
  if (!authorized(req)) return new Response("Unauthorized", { status: 401 });
  const store = getEnrichStore();
  const stale = await store.listStale(5 * 60_000, MAX_ATTEMPTS, 25);
  await enrichMany(
    store,
    stale.map((l) => l.id),
  );
  return Response.json({ retried: stale.length });
}
