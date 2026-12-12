import type { Metadata } from "next";
import { LegalPage } from "@/components/legal/legal-page";

export const metadata: Metadata = { title: "Terms" };

const CONTACT = "markly.app.mail@gmail.com";

export default function TermsPage() {
  return (
    <LegalPage title="Terms" updated="12 December 2026">
      <p>
        Markly is a free, invite-only personal project for saving links. By using it you agree to these short terms.
      </p>

      <h2>Using Markly</h2>
      <ul>
        <li>Keep your sign-in private. You're responsible for what's saved in your account.</li>
        <li>Don't use Markly to store or share anything illegal, or to overload or attack the service.</li>
        <li>Links, videos and thumbnails belong to their owners. Markly keeps a copy only so your cards display.</li>
      </ul>

      <h2>No guarantees</h2>
      <p>
        Markly is provided as it is, for free. It may change, pause or stop, and it may have bugs. Keep your own copy of
        anything important. To the extent the law allows, the owner isn't liable for losses from using it.
      </p>

      <h2>Accounts</h2>
      <p>
        You can delete your account at any time from the Account page. The owner may remove accounts that break these
        terms.
      </p>

      <h2>Changes and contact</h2>
      <p>
        These terms may be updated; the date at the top shows the latest version. Questions:{" "}
        <a href={`mailto:${CONTACT}`} className="font-semibold underline underline-offset-4">
          {CONTACT}
        </a>
      </p>
    </LegalPage>
  );
}
