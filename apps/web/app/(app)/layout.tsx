import { redirect } from "next/navigation";
import { AppShell } from "@/components/shell/app-shell";
import { getRepo, getSession } from "@/lib/data";
import { toCollectionDTO } from "@/lib/data/dto";

export default async function AppLayout({ children }: LayoutProps<"/">) {
  const session = await getSession();
  if (!session) redirect("/login");
  const repo = await getRepo();
  const [collections, counts] = await Promise.all([repo.listCollections(), repo.counts()]);
  return (
    <AppShell
      collections={collections.map(toCollectionDTO)}
      counts={counts}
      mode={session.mode}
      email={session.email}
      name={session.name}
      avatarUrl={session.avatarUrl}
    >
      {children}
    </AppShell>
  );
}
