import type { Metadata } from "next";
import { BoardPage } from "@/components/board/board-page";

export const metadata: Metadata = { title: "All links" };

export default async function AllLinksPage({ searchParams }: PageProps<"/">) {
  return <BoardPage scope={{ kind: "all" }} searchParams={await searchParams} />;
}
