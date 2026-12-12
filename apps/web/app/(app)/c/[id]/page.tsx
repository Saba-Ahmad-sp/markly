import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { BoardPage } from "@/components/board/board-page";
import { getRepo } from "@/lib/data";

const UUID = /^[0-9a-f-]{36}$/i;

async function load(id: string) {
  if (!UUID.test(id)) return null;
  const repo = await getRepo();
  return repo.getCollection(id);
}

export async function generateMetadata({ params }: PageProps<"/c/[id]">): Promise<Metadata> {
  const collection = await load((await params).id);
  return { title: collection?.name ?? "Collection" };
}

export default async function CollectionPage({ params, searchParams }: PageProps<"/c/[id]">) {
  const collection = await load((await params).id);
  if (!collection) notFound();
  return (
    <BoardPage
      scope={{ kind: "collection", id: collection.id, name: collection.name, emoji: collection.emoji }}
      searchParams={await searchParams}
    />
  );
}
