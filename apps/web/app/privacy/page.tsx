import type { Metadata } from "next";
import { LegalPage } from "@/components/legal/legal-page";

export const metadata: Metadata = { title: "Privacy" };

const CONTACT = "markly.app.mail@gmail.com";

export default function PrivacyPage() {
  return (
    <LegalPage title="Privacy" updated="12 December 2026">
      <p>
        Markly is a small personal project: a private place to save YouTube videos, Shorts and other links as cards.
        Anyone can create a free account. This page explains, in plain words, what Markly keeps and why.
      </p>

      <h2>What Markly stores</h2>
      <ul>
        <li>
          <strong>Your account:</strong> your email address, and if you choose, a name, a profile photo and a password
          (stored only as a secure hash).
        </li>
        <li>
          <strong>From Google, if you sign in with Google:</strong> only your name, email address and profile photo.
          Markly never gets access to your Gmail, Drive, YouTube account or contacts.
        </li>
        <li>
          <strong>What you save:</strong> the links you add, your collections and notes, and a copy of each link's title
          and thumbnail so your cards keep working if the original changes.
        </li>
        <li>
          <strong>Sign-in cookies:</strong> only what's needed to keep you signed in. No advertising or tracking
          cookies.
        </li>
      </ul>

      <h2>How it's used</h2>
      <p>
        Only to run Markly for you: show your cards, keep you signed in and send the codes you ask for. Your data is
        never sold, never used for ads and never shared with anyone else. Each account's data is walled off from every
        other account at the database level.
      </p>

      <h2>Where it lives</h2>
      <p>
        Data is stored with Supabase (database, sign-in and file storage) and the site is served by Vercel. Sign-in
        codes are sent by email. These providers process data only to provide those services.
      </p>

      <h2>Deleting your data</h2>
      <p>
        Open <strong>Account → Delete account</strong>. Your account, collections, links, notes and saved thumbnails are
        deleted for good. You can also remove Markly's access in your Google Account under "Third-party apps and
        services".
      </p>

      <h2>Contact</h2>
      <p>
        Questions about your data:{" "}
        <a href={`mailto:${CONTACT}`} className="font-semibold underline underline-offset-4">
          {CONTACT}
        </a>
      </p>
    </LegalPage>
  );
}
