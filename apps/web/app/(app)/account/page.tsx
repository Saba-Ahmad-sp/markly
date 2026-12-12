import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AccountSettings } from "@/components/account/account-settings";
import { getSession } from "@/lib/data";

export const metadata: Metadata = { title: "Account" };

export default async function AccountPage() {
  const session = await getSession();
  if (!session) redirect("/login?next=/account");

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col px-5 py-10 lg:py-16">
      <h1 className="sr-only font-condensed text-4xl font-bold sm:not-sr-only">Account</h1>
      {session.mode === "local" ? (
        <p className="mt-3 text-muted-foreground">
          Markly is running in local data mode, so there's no account to manage. Everything is stored on this PC.
        </p>
      ) : (
        <AccountSettings
          email={session.email}
          name={session.name}
          avatarUrl={session.avatarUrl}
          providers={session.providers}
        />
      )}
    </div>
  );
}
