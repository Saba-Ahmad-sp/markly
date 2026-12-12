import type { Metadata } from "next";
import { BoardPage } from "@/components/board/board-page";

export const metadata: Metadata = { title: "Inbox" };

export default async function InboxPage({ searchParams }: PageProps<"/inbox">) {
  return <BoardPage scope={{ kind: "inbox" }} searchParams={await searchParams} />;
}
