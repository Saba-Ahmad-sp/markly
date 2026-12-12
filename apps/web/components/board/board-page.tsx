import { linkFilter } from "@markly/shared";
import type { Scope } from "@/lib/client/scope";
import { getRepo } from "@/lib/data";
import { toLinkDTO } from "@/lib/data/dto";
import { LinkBoard } from "./link-board";

const PAGE_SIZE = 40;

type Search = Record<string, string | string[] | undefined>;
const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

/** Server side of every grid page: reads filters from the URL and loads the first page. */
export async function BoardPage({ scope, searchParams }: { scope: Scope; searchParams: Search }) {
  const parsed = linkFilter.safeParse({
    collection: scope.kind === "collection" ? scope.id : scope.kind,
    type: first(searchParams.type) ?? "all",
    q: first(searchParams.q) ?? "",
    watched: first(searchParams.watched) ?? "any",
  });
  const filter = parsed.success
    ? parsed.data
    : {
        collection: scope.kind === "collection" ? scope.id : scope.kind,
        type: "all" as const,
        q: "",
        watched: "any" as const,
      };
  const highlight = first(searchParams.highlight) ?? null;
  const anchorId = highlight && /^[0-9a-f-]{36}$/i.test(highlight) ? highlight : null;

  const repo = await getRepo();
  const page = await repo.listLinks({ ...filter, anchorId, limit: PAGE_SIZE });
  const key = `${filter.collection}|${filter.type}|${filter.q}|${filter.watched}|${anchorId ?? ""}`;

  return (
    <LinkBoard
      key={key}
      scope={scope}
      filter={{ type: filter.type, q: filter.q, watched: filter.watched }}
      initialItems={page.items.map(toLinkDTO)}
      initialCursor={page.nextCursor}
      hasNewer={page.hasNewer}
      highlightId={anchorId}
    />
  );
}
