# PLAN.md: Markly, a visual link vault

> **What this file is:** the single source of truth for _what_ we are building and _in what order_.
> It is a living document: update it when a decision changes, and tick milestones off as they ship.
> Claude reads it on demand (`@PLAN.md`); the always-loaded rules live in `AGENTS.md` / `CLAUDE.md` (created after this plan is approved).
>
> Last verified against live registries and docs: **2026-12-10**

---

## 0. Ground rules: private, nothing published (non-negotiable)

- **The goal is privacy.** Nobody at the owner's office should be able to see what's being built.
- **The internet is fine.** Use it for docs, packages, YouTube metadata and the Supabase cloud database.
- **Nothing gets published or shared online.** Claude never creates artifacts, Claude Docs, NotebookLM notebooks, gists or any other shareable page. Git is fine: code is committed and pushed to the owner's **personal, private** GitHub repo. Never use a work org, and never make the repo public. The no-publishing rules are enforced by deny rules in `.claude/settings.json`.
- **Use personal accounts only:**
  - Supabase: the owner's **personal** account and a personal organization.
  - Google Cloud (for the OAuth client): personal.
  - Hosting: personal.
  - Never use a work email, a work org or a work GitHub.
- The only thing that ever becomes public is the **finished website**, and only when the owner says "deploy".
- No third-party telemetry during development (no Sentry, no CI bots). Next.js telemetry is turned off (`next telemetry disable`).

---

## 1. Product in one paragraph

People save links by messaging them to themselves on WhatsApp. Saving is fast, but finding them later is painful.
**Markly** keeps the speed of that habit (paste or share, done) and adds a calm, Pinterest-style visual library.
Every link becomes a card with a permanent thumbnail and title, sorted into collections, and you can search it from any device.

**Primary content for now: YouTube videos and Shorts.** These get first-class treatment: vertical Shorts cards, duration, channel, an in-app player that resumes at the saved timestamp, and a Videos/Shorts filter. Every other site still works, through the generic resolver.

**v1 scope = the web app only.** The mobile Expo share-sheet app comes later, and v1 is structured so it can plug in without rewrites.

### Name (pending your confirmation)

**Markly** (decided 2026-12-10). The name is "marker" + "-ly": the yellow grease-pencil marker from the light-table design (§9) that circles what matters. The owner will check domain, App Store and trademark availability before going public. The logo idea is a short yellow marker stroke under a frame.
Check domain, App Store and trademark availability before committing. The name only touches `app/layout.tsx` metadata, the logo and the PWA manifest.

---

## 2. Goals and non-goals for v1

**Goals**

1. **Clipboard-first saving, straight into collections.** Open a collection and press `Ctrl/⌘+V`: the link is saved _into that collection_ in **≤ 2 seconds**. Pasting a block of text containing many links saves them all. Copying works the other way too: selected cards copy out as URLs. Full spec in §8a. Secondary paths: ⌘K bar, drag-and-drop, bookmarklet, Android PWA share target.
2. **Every card looks good**: a real thumbnail when possible, and a designed typographic card when not. A broken image should never show.
3. Collections: create, rename, delete, reorder, and move links (drag or menu). Links without a collection land in **Inbox**.
4. Search title, description, note and site name, and filter by platform and collection.
5. Thumbnails are **cached permanently** in Supabase Storage.

**Non-goals for v1:** sharing collections publicly, teams, tags (v1.1), AI auto-categorising (v1.2), the native mobile app (v2), a browser extension (v1.2).

---

## 3. Review of the Gemini plan: what we keep and what we change

| Gemini suggestion                              | Verdict                                | Why (verified Dec 2026)                                                                                                                                                                                                                                                      |
| ---------------------------------------------- | -------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Supabase instead of Django                     | ✅ Keep                                | Gives auth, Postgres, RLS, Storage and Realtime in one service, shared by the web and mobile apps.                                                                                                                                                                           |
| Cache thumbnails in Storage                    | ✅ Keep, extend                        | Also resize to WebP with `sharp`, and store **width/height + dominant colour** so the masonry layout has no layout shift.                                                                                                                                                    |
| oEmbed first for Instagram & X                 | ❌ Outdated                            | Meta **removed `thumbnail_url`/`author_name` from Instagram oEmbed on 2025-11-03**, and the endpoint now needs App Review. X's public oEmbed returns no thumbnail.                                                                                                           |
| FastAPI + yt-dlp as the core extractor         | ⚠️ Demote to an optional fallback (M8) | yt-dlp Instagram extraction usually needs **logged-in cookies**, datacenter IPs get blocked, and the account risks a ban. YouTube in yt-dlp now requires a **JS runtime (Deno) + `yt-dlp-ejs`** (since 2025.11). Each of these adds ops cost. Most links resolve without it. |
| Metadata engine in Python                      | 🔄 Change                              | Do steps 1–2 (resolvers + Open Graph) in **TypeScript inside Next.js**. That means one language and one deploy. Python is called only when TypeScript fails.                                                                                                                 |
| Background processing as an "optional upgrade" | 🔄 Make core                           | Insert the row instantly (`status='pending'`), enrich in the background with Next.js `after()`, and push the result to the UI via **Supabase Realtime**. Fast saving is the whole product.                                                                                   |
| Starter schema                                 | 🔄 Harden                              | Add `normalized_url` + unique index (duplicate detection), `status`, image dimensions, a full-text `tsvector`, composite FK so a link can't point at _another user's_ collection, RLS `with check`, and the `(select auth.uid())` performance pattern.                       |
| Not mentioned                                  | ➕ Add                                 | **SSRF protection.** We fetch arbitrary user-supplied URLs server-side, so private/metadata IPs must be blocked.                                                                                                                                                             |
| PWA only blocks iOS share sheet                | ✅ Correct                             | So v1 ships a PWA share target (Android) + bookmarklet, and the Expo app in v2 solves iOS.                                                                                                                                                                                   |

---

## 4. Architecture

```
 Browser (Next.js RSC + client islands)
   │  paste / ⌘K / drop / bookmarklet / PWA share target
   ▼
 Server Action  saveLink(url, collectionId?)
   1. zod-validate → normalize URL → detect platform
   2. INSERT links (status='pending')  ── ON CONFLICT (user_id, normalized_url) → "already saved"
   3. after(() => enrich(linkId))       ── response returns immediately
   ▼
 enrich(linkId)   (server-only, lib/extract/*)
   resolver by platform → OG/Twitter-card/JSON-LD scrape → [optional] Python yt-dlp service
   → download image (SSRF-safe) → sharp: resize 800w WebP + dominant colour
   → upload to Storage `thumbnails/{user_id}/{link_id}.webp`
   → UPDATE links SET status='ready' | 'failed'
   ▼
 Supabase Realtime (RLS-filtered) → card swaps from skeleton to thumbnail live
```

A retry job (Vercel Cron or Supabase `pg_cron` → route handler) re-enriches rows stuck in `pending` for more than 5 minutes, up to 3 attempts.

---

## 5. Tech stack (versions verified on npm / PyPI on 2026-12-10)

| Area               | Choice                                                         | Version                                    | Notes                                                                                                                                                                             |
| ------------------ | -------------------------------------------------------------- | ------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Runtime            | Node.js                                                        | 24 LTS (local: 24.18)                      |                                                                                                                                                                                   |
| Package manager    | pnpm workspaces                                                | 11.x                                       | Monorepo-ready for the mobile app.                                                                                                                                                |
| Framework          | Next.js App Router                                             | **16.5.x**                                 | Uses `proxy.ts` (not `middleware.ts`) since v16, Turbopack default, `after()`, Server Actions.                                                                                    |
| UI                 | React                                                          | 19.3                                       | `useOptimistic`, `useActionState`.                                                                                                                                                |
| Language           | TypeScript                                                     | use the version `create-next-app` installs | **TS 7.0 (Go-native) is out**, but JS compiler-API consumers may lag. Adopt only after confirming that `next build` type-checks cleanly.                                          |
| Styling            | Tailwind CSS                                                   | 4.3                                        | CSS-first `@theme` tokens.                                                                                                                                                        |
| Components         | shadcn/ui on **Base UI** (`@base-ui/react` 1.9)                | CLI 4.24                                   | Base UI has been shadcn's default since Jul 2026; Radix is still supported. Components are copied into the repo and **restyled** to our tokens. See §5a for the add-on libraries. |
| Animation          | Motion (`motion/react`)                                        | 15.x                                       | Layout animations for cards entering and moving.                                                                                                                                  |
| Validation         | zod                                                            | 4.x                                        | Shared between server actions and forms.                                                                                                                                          |
| DB/Auth/Storage    | Supabase (`@supabase/supabase-js` 2.120, `@supabase/ssr` 0.12) |                                            | **New key model**: `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` (client) + `SUPABASE_SECRET_KEY` (server only).                                                                         |
| Scraping           | `cheerio` + native `fetch` (undici) + `ipaddr.js`              |                                            | SSRF guard.                                                                                                                                                                       |
| Images             | `sharp`                                                        |                                            | Resize, WebP, dominant colour.                                                                                                                                                    |
| Lint/format        | Biome                                                          |                                            | Next 16 removed `next lint`. One fast tool.                                                                                                                                       |
| Unit tests         | Vitest                                                         | 5.x                                        | Resolvers and URL normalizer, using HTML fixtures.                                                                                                                                |
| E2E                | Playwright                                                     | 1.65                                       | Save → card appears → move → search.                                                                                                                                              |
| Optional extractor | Python FastAPI 0.166 + yt-dlp 2026.12.x + Deno                 |                                            | Milestone 8 only.                                                                                                                                                                 |
| Hosting            | Vercel (web) + Supabase Cloud                                  |                                            |                                                                                                                                                                                   |

---

## 5a. UI libraries (versions checked on npm on 2026-12-10)

**Rule:** a library goes in only if it beats ~50 lines of our own code _and_ can be restyled to our tokens. Registry components (shadcn-style) are **copied into the repo**, so we own and edit them.

| Need                                                                                 | Pick                                                  | Version              | Why / notes                                                                                                       |
| ------------------------------------------------------------------------------------ | ----------------------------------------------------- | -------------------- | ----------------------------------------------------------------------------------------------------------------- |
| Base components (dialog, menu, popover, tooltip, select)                             | **shadcn/ui + Base UI**                               | `@base-ui/react` 1.9 | Accessible, unstyled primitives; we own the styles                                                                |
| Command palette (⌘K)                                                                 | **cmdk** (via shadcn `Command`)                       | 1.1                  | The standard; Linear-style                                                                                        |
| Toasts with Undo / Move actions                                                      | **sonner**                                            | 2.0                  | Beautiful by default, supports action buttons, stacks nicely                                                      |
| Drag cards → sidebar collections, reorder collections, **drop URLs from other tabs** | **Pragmatic drag and drop** (Atlassian)               | 4.0                  | Built on native HTML DnD, so it also accepts links dragged in from other browser tabs (dnd-kit can't). Tiny core. |
| Icons                                                                                | **lucide-react**                                      | 1.89                 | Clean, consistent, actively maintained                                                                            |
| Brand glyphs (YouTube, Instagram, X)                                                 | **simple-icons** (SVG paths)                          | latest               | Only the few we need, inlined                                                                                     |
| Dark mode                                                                            | **next-themes**                                       | 0.4                  | No flash on load                                                                                                  |
| Filters/search in the URL (shareable, back button works)                             | **nuqs**                                              | 2.10                 | Type-safe URL state for `?q=&type=shorts`                                                                         |
| Animated counters ("128 links")                                                      | **NumberFlow** (`@number-flow/react`)                 | 0.6                  | Small, elegant detail                                                                                             |
| Long lists (> 1,000 cards, later)                                                    | **@tanstack/react-virtual**                           | 3.14                 | Only when needed                                                                                                  |
| Fonts                                                                                | **next/font** with **Archivo** (variable, width axis) | —                    | Downloaded at build time and self-hosted, so pages make no runtime calls to Google                                |

**"Delight" registries: copy in 2–3 effects at most, never whole pages**

- **Magic UI** (free): `BlurFade` for cards appearing, `NumberTicker`, `ShineBorder` for the paste-zone highlight.
- **Motion Primitives** / **Animate UI** (free): text and transition effects for empty states and the login page.
- **coss UI** (formerly Origin UI, free): polished inputs and comboboxes for the collection picker.
- **Aceternity UI** (partly paid): reference for ideas only. It's flashy, so we use it sparingly or not at all.

**Deliberately not used:** a masonry library (the main options, `masonic` and `react-masonry-css`, are stale, and our packer is ~40 lines using stored dimensions). `vaul` (unmaintained since 2024, so we use a Base UI dialog for the mobile sheet). A YouTube embed package (our own facade is ~20 lines, see §8b).

---

## 6. Repository layout

```
markly/
├─ apps/
│  └─ web/                     # Next.js 16
│     ├─ app/
│     │  ├─ (auth)/login/      # Google + email code
│     │  ├─ (app)/             # authenticated shell
│     │  │  ├─ page.tsx        # Inbox / All
│     │  │  └─ c/[id]/page.tsx # collection view
│     │  ├─ share/route.ts     # PWA share-target receiver
│     │  └─ api/cron/enrich/route.ts
│     ├─ components/{ui,cards,grid,command}/
│     ├─ lib/
│     │  ├─ supabase/{client,server,admin}.ts
│     │  ├─ extract/           # server-only metadata pipeline
│     │  │  ├─ index.ts        # enrich(linkId)
│     │  │  ├─ resolvers/{youtube,vimeo,tiktok,x,instagram,reddit,generic}.ts
│     │  │  ├─ safe-fetch.ts   # SSRF guard, timeouts, size caps
│     │  │  └─ image.ts        # sharp + upload
│     │  └─ actions/           # server actions (links, collections)
│     └─ proxy.ts              # Supabase session refresh + route guard
├─ packages/
│  └─ shared/                  # URL normalizer, platform detection, zod schemas, DB types
├─ services/
│  └─ extractor/               # (M8) FastAPI + yt-dlp, Dockerfile
├─ supabase/
│  ├─ migrations/              # SQL, the only way the schema changes
│  └─ seed.sql
├─ PLAN.md  AGENTS.md  CLAUDE.md
└─ .claude/ (settings.json, agents/, skills/)
```

`packages/shared` is what the future Expo app reuses (normalizer, platform detection, types).

---

## 7. Data model (first migration)

```sql
create type public.platform as enum ('youtube','instagram','tiktok','x','vimeo','reddit','web');
create type public.enrich_status as enum ('pending','ready','failed');

create table public.collections (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name        text not null check (char_length(name) between 1 and 80),
  emoji       text,
  position    double precision not null default 0,     -- fractional ordering for drag-reorder
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (user_id, name),
  unique (id, user_id)                                  -- target for composite FK below
);

create table public.links (
  id               uuid primary key default gen_random_uuid(),
  user_id          uuid not null default auth.uid() references auth.users(id) on delete cascade,
  collection_id    uuid,
  url              text not null,
  normalized_url   text not null,
  platform         public.platform not null default 'web',
  title            text,
  description      text,
  site_name        text,
  author_name      text,
  favicon_url      text,
  thumbnail_path   text,                 -- storage path, not a CDN URL
  thumb_width      int,
  thumb_height     int,
  dominant_color   text,                 -- '#aabbcc', used as the placeholder background
  note             text,
  -- YouTube-first fields (null for other platforms)
  media_kind       text check (media_kind in ('video','short','live','page')),
  video_id         text,                 -- YouTube video id
  duration_seconds int,
  start_seconds    int,                  -- from ?t= / &t= so playback resumes there
  published_at     timestamptz,
  channel_name     text,
  channel_url      text,
  watched_at       timestamptz,          -- "watch later" → mark as watched
  status           public.enrich_status not null default 'pending',
  attempts         int not null default 0,
  last_error       text,
  search           tsvector generated always as (
                     to_tsvector('simple',
                       coalesce(title,'') || ' ' || coalesce(description,'') || ' ' ||
                       coalesce(note,'')  || ' ' || coalesce(site_name,'') || ' ' || coalesce(author_name,'') || ' ' ||
                       coalesce(channel_name,''))
                   ) stored,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  unique (user_id, normalized_url),
  -- a link can only point at a collection owned by the same user
  foreign key (collection_id, user_id) references public.collections(id, user_id)
    on delete set null (collection_id)
);

create index links_user_created_idx on public.links (user_id, created_at desc);
create index links_collection_idx   on public.links (collection_id);
create index links_search_idx       on public.links using gin (search);
create index links_pending_idx      on public.links (status) where status = 'pending';
create index links_kind_idx         on public.links (user_id, platform, media_kind);
-- the same YouTube video saved as /watch, youtu.be or /shorts is still one link
create unique index links_user_video_uidx on public.links (user_id, video_id) where video_id is not null;

alter table public.collections enable row level security;
alter table public.links       enable row level security;

create policy "own collections" on public.collections for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "own links" on public.links for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

-- + updated_at trigger on both tables
-- + add public.links to the supabase_realtime publication
```

**Storage:** bucket `thumbnails`, **public read** (thumbnails of public web content; paths are unguessable UUIDs, and public reads are CDN-cacheable). Writes come only from the server through the secret key. The path is `{user_id}/{link_id}.webp`.

---

## 7a. Accounts and login

**Per user.** Every person has their own private Markly. Each row stores `user_id`, and row level security (§7) makes Postgres itself refuse to return or change anyone else's rows, even if the app code has a bug.

**Supabase Auth is the login system.** It is the best fit for this stack: the logged-in user's ID flows straight into the database's security rules (`auth.uid()`), sessions live in secure cookies through `@supabase/ssr` (PKCE flow), and the same setup works for the dev and production projects. Clerk, Auth.js or Better Auth would add a second user system next to Supabase and make the security rules harder. They aren't better here.

| Method                             | v1?                         | Notes                                                                                                                                                                                                                                            |
| ---------------------------------- | --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Continue with Google**           | ✅ primary                  | This _is_ OAuth: OpenID Connect on top of OAuth 2.0. Supabase runs the whole flow; we don't write any OAuth code. One click for anyone with Gmail.                                                                                               |
| **Email + 6-digit code**           | ✅ fallback                 | For people without Google, or if Google sign-in fails. A **code rather than a magic link**, because a link opened in the phone's mail app logs in the phone, not the laptop you started on.                                                      |
| **Google One Tap**                 | ✅ primary (owner's choice) | A "Continue as <name>, <email>" pop-up appears on its own on the login page; one click signs in. Uses Google Identity Services with FedCM + `supabase.auth.signInWithIdToken` (with a nonce). Same Google Cloud client as the button.            |
| Passkeys (Face ID / Windows Hello) | later                       | Supabase passkeys are beta/experimental since May 2026, so the API may change. Add as "Add a passkey" in settings once stable.                                                                                                                   |
| Passwords                          | ✅ optional (owner, 12-12)  | Owner asked for it. Anyone can **set** a password on the Account page after an emailed code (Supabase reauthentication + "Secure password change"), then sign in with email + password. **Forgot password** = emailed reset code → new password. |

**Google button = popup.** The "Continue with Google" button is Google's own rendered button (Google Identity Services `renderButton`, `ux_mode: popup`): the account chooser opens in a popup and signs in with `signInWithIdToken`, same nonce as One Tap. If Google's script can't load, our own button falls back to the full-page OAuth redirect.

**Account page (`/account`).** Profile photo (shrunk in the browser, re-encoded to a 256px WebP by sharp, stored in the `thumbnails` bucket under `<userId>/avatar-*.webp`), name, email and sign-in methods; set/change password with an emailed code; sign out on every device; delete account (removes storage files, then the auth user; collections and links cascade). Profile fields live in `user_metadata` under `markly_*` keys so a Google sign-in can't overwrite them.

**Email.** All auth email goes through custom SMTP (a dedicated Gmail + app password) with the branded templates in `supabase/templates/` (sign-in code, welcome code, password reset code, change-password code).

**Privacy:** Google sign-in requests only the `openid email profile` scopes (name, email and avatar). Markly **never** gets access to your Gmail messages, Drive or YouTube account.

**Local development:**

- Email codes are real emails from the Supabase dev project. The built-in sender only delivers to members of the Supabase organization, so use your own address while developing. Tests use admin-generated codes.
- Google sign-in on localhost needs an OAuth client that **you** create in Google Cloud Console (Claude doesn't create accounts or credentials). Use your **personal** Google account. Set the redirect URI to `https://<dev-project-ref>.supabase.co/auth/v1/callback` and the JS origin to `http://localhost:4317`. Paste the client ID and secret into the Supabase dashboard (Authentication → Providers → Google).
- Until that client exists, email codes are enough to build and test everything.

**Sign-up control (open question 2):** sign-ups are **open to everyone** since 2026-12-12 (migration `20261212000000_open_signups.sql`). The old allow-list table is kept unused, so invite-only can return by re-creating its trigger.

---

## 8. Metadata pipeline (resolver order)

`normalizeUrl()` lowercases the host, strips `www.`, drops tracking params (`utm_*`, `fbclid`, `gclid`, `igsh`, `si`, `feature`, `ref`), maps `youtu.be/ID` and `/shorts/ID` to `youtube.com/watch?v=ID`, strips the trailing slash and the hash.

| Platform    | Strategy (stop at first success)                                                                                                              |
| ----------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| YouTube     | ⭐ Primary platform. See §8b.                                                                                                                 |
| Vimeo       | `vimeo.com/api/oembed.json`.                                                                                                                  |
| TikTok      | `tiktok.com/oembed` (still returns `thumbnail_url`).                                                                                          |
| X / Twitter | Best effort: the unofficial `api.fxtwitter.com/status/{id}` JSON (media + text) → OG scrape → typographic card. **Unofficial and may break.** |
| Instagram   | OG scrape with UA `facebookexternalhit/1.1` (`og:image` is often cropped) → M8 yt-dlp fallback → branded typographic card.                    |
| Reddit      | OG scrape (`og:image`), falling back to the subreddit icon.                                                                                   |
| Generic web | `og:image` → `twitter:image` → JSON-LD `image` → largest `<link rel=icon>` → typographic card. Title from `og:title` → `<title>`.             |

**`safeFetch` rules (non-negotiable):** http/https only. DNS-resolve and reject private, loopback, link-local, CGNAT and metadata addresses (`169.254.169.254`), re-checking on every redirect (max 3). 8s timeout. HTML cap 2 MB, image cap 10 MB. Image content-type allow-list. Never render fetched HTML.

**Testing:** every resolver gets saved HTML/JSON fixtures in `__fixtures__/`, so unit tests never hit the network.

---

## 8b. YouTube & Shorts: the primary platform

**URL parsing** (in `packages/shared`, heavily unit-tested). Accept `youtube.com/watch?v=`, `youtu.be/`, `/shorts/`, `/live/`, `/embed/`, and `m.`, `music.` and `www.` hosts. Extract the 11-character `video_id`. Read `t=`/`start=` (`90`, `1m30s`) into `start_seconds`. The normalized URL is `https://www.youtube.com/watch?v={id}` for videos and `https://www.youtube.com/shorts/{id}` for Shorts, so the same video saved from two URL forms counts as a duplicate (dedupe key = `video_id`). Playlist and channel URLs fall through to the generic resolver for now.

**Metadata, in two tiers:**

1. **No key needed (default):** `youtube.com/oembed?url=…&format=json` gives title, channel name and channel URL (verified working 2026-12-10).
2. **Optional `YOUTUBE_API_KEY`:** YouTube Data API v3 `videos.list?part=snippet,contentDetails&id=…` gives duration, publish date and the best thumbnails. It costs **1 quota unit per call for up to 50 IDs**, against a free quota of 10,000 units/day, which is effectively unlimited for personal use. It's worth adding: duration badges make the grid far more useful.

**Thumbnails** (download → sharp → our Storage):

- **Video:** `i.ytimg.com/vi/{id}/maxresdefault.jpg` (1280×720), falling back to `hqdefault.jpg`. Some older videos have no maxres, so check the HTTP status and the real image size.
- **Short:** try `oar2.jpg`. It is unofficial, but it returns a vertical cover for Shorts in third-party tests. Accept it **only if** sharp reports a portrait image. Otherwise take `hqdefault.jpg` and **center-crop it to 9:16** (the Short's frame sits in the middle of the letterboxed 4:3 image). `oardefault.jpg` returned 404 in our test, so it is not used. Add fixtures for both cases in M3.
- **Detecting a Short:** the `/shorts/` URL, or Data API duration ≤ 180s _plus_ a portrait thumbnail.

**Card design**

- **Video card:** 16:9 thumbnail, duration badge (bottom right, `12:04`), title, then channel · date.
- **Short card:** 9:16, a small "Shorts" glyph at the top left, title overlaid on a bottom gradient. The masonry layout handles the mixed heights naturally, which makes the grid look like a real gallery.
- **Filter chips:** `All · Videos · Shorts · Other`. A "Watched" toggle fades watched cards to 60% opacity.

**In-app player (watch on the laptop)**

- Clicking a card opens a modal player: a privacy-friendly facade (our cached thumbnail with a play button). The `youtube-nocookie.com` iframe loads only on click and starts at `start_seconds`. The modal is 16:9 for videos and 9:16, centred, for Shorts.
- Keys: `←/→` previous/next card in the current view, `W` toggles watched, `O` opens on YouTube, `Esc` closes. Watching to the end can auto-mark as watched (via the IFrame API `postMessage` state).

---

## 8a. Clipboard capture spec (core feature)

The mental model is _"a clipboard that sorts itself"_: wherever you are, paste and it lands there.

**Paste in (`Ctrl/⌘+V`)**, with a document-level `paste` listener that is ignored while typing in an input or textarea:

| Where you are                        | What happens                                                                                      |
| ------------------------------------ | ------------------------------------------------------------------------------------------------- |
| A collection page                    | Saved **into that collection**                                                                    |
| Inbox / All                          | Saved to Inbox (no collection)                                                                    |
| `Ctrl/⌘+Shift+V` anywhere            | Collection picker opens first (type to filter, Enter to save, can create a new collection inline) |
| Hovering a collection in the sidebar | Saved into the hovered collection                                                                 |

- **Extract URLs** from every clipboard flavour: `text/uri-list`, `href`s inside `text/html`, and URLs found in `text/plain` (handles messy text like a forwarded WhatsApp message: "check this 👉 https://…"). Dedupe them within the paste.
- **1 URL**: saved instantly, optimistic card + toast `Saved to Recipes · Undo · Move`.
- **2–50 URLs**: a review sheet lists them with checkboxes: "Save 12 links to Recipes (3 already saved, 1 invalid)". Enter confirms.
- **Duplicate → take the user to the saved link.** When a single pasted or shared link already exists:
  1. Toast: **"Link already exists · in Fitness · saved 3 days ago"**, with actions **Move here** (only when pasted from a different collection) and **Dismiss**.
  2. **Navigate** to `/c/{collectionId}?highlight={linkId}` (or Inbox), **smooth-scroll** to the card and **pulse a highlight ring** on it for about 2s, then remove `?highlight` from the URL.
  3. If the card is outside the loaded infinite-scroll page, the server loads the page **anchored at that link** (cursor = its `created_at`) so it is always on screen, with "Load newer" above it.
  4. If it's already in the current collection, there is no navigation: just scroll and highlight.
  5. Respect `prefers-reduced-motion`: jump instead of smooth-scrolling, and use a static ring instead of a pulse.
  - **Batch paste:** no auto-redirect. The review sheet lists duplicates as "Already saved in Fitness → **Go to**", and each row jumps to that card.
  - **Duplicate check:** `video_id` for YouTube, `normalized_url` for everything else (§8, §8b). `saveLinks` returns `duplicate { linkId, collectionId, collectionName, createdAt }`.
- **Undo**: `Ctrl/⌘+Z` or the toast button deletes what was just pasted.
- **Paste button** in each collection header for touch devices, using `navigator.clipboard.readText()` on click (needs a user gesture; supported in current Chrome, Safari and Firefox). If permission is denied it falls back to an inline input that is focused and ready for a long-press paste.
- **Drag-and-drop** a URL or text onto the grid or onto a sidebar collection, with the same routing rules.

**Copy out**

- Select cards (click, `Shift`-click range, `Ctrl/⌘+A`), then `Ctrl/⌘+C` copies their URLs newline-separated. The HTML flavour pastes as titled links into docs and notes.
- Card menu: "Copy link". Collection menu: "Copy all links".

**Server side:** `saveLinks({ urls: string[] /* max 50 */, collectionId: uuid | null })` returns one result per URL (`saved | duplicate(existingId, collectionId) | invalid`) via a single `insert … on conflict do nothing returning`. Enrichment runs in `after()` with **concurrency 4**, so a 50-link paste doesn't overload the server.

**Privacy:** we never read the clipboard on our own (no auto-read on page focus). It is read only on a paste event or a button click.

**Bonus (M7):** _Import WhatsApp chat_. Upload the `.txt` export of your "message yourself" chat. The same URL extractor pulls out every link with its date, and they land in Inbox. That migrates your old habit in one step.

---

## 9. Design direction: "light table"

**Concept.** Photographers sort film on a backlit light table and mark the keepers with a yellow grease pencil. Markly is the same act for videos: a cool, evenly lit surface where saved videos sit like frames on a contact sheet, and a single yellow marker shows what needs your attention. It replaces the earlier "quiet gallery" tokens (warm cream, serif display, ember accent), which are one of the most common AI-generated looks and say nothing about video.

**References studied:** mymind (content-first calm), Are.na (restraint), Cosmos (image-first gallery), Pinterest and Savee (masonry density), Linear and Raycast (⌘K, keyboard speed), and physical contact sheets and light tables.

**Principles**

1. **The thumbnails are the colour.** The chrome is cool neutral grey; the videos supply the colour.
2. **One marker, used only for attention:** the selection ring, the duplicate-link highlight (a hand-drawn circle around the existing card), the paste target and the primary button. Nothing decorative is yellow.
3. **Frames, not widgets.** Cards are thumbnails first, with a small radius (6px) like a mounted slide. Shorts are tall frames, so the mixed heights read as a contact sheet.
4. **Every state is designed**: pending (shimmer over the dominant colour), no image (a typographic card), empty collection, no search results.
5. **Keyboard-first and mouse-friendly.** `⌘K` opens the command bar, paste saves, `/` focuses search, `1–9` jumps to a collection, `E` moves the selected card.

**Tokens (initial, to be tuned in M4)**

- Light ("light table"): background `#F2F4F6`, surface `#FFFFFF`, ink (graphite) `#1E2226`, muted `#69717A`, line `#D6DBE0`, marker `#F2B705`, marker text on light backgrounds `#7A5A00`
- Dark ("darkroom"): background `#141618`, surface `#1C1F22`, ink `#E8EAED`, muted `#8C939B`, line `#2B3035`, marker `#F2B705`
- Type: one family, **Archivo** (variable, width axis 62–125, self-hosted through `next/font`). Condensed bold for collection titles and typographic cards, normal width for UI. No serif and no monospace for labels.
- Radius 6px on cards, 8px on controls and 12px on dialogs. No shadows at rest; on hover the card rises 2px with a 1px graphite outline. Motion 150–220ms ease-out, and `prefers-reduced-motion` is respected.

### 9a. Every screen size: phone, tablet, laptop, desktop

Mobile-first CSS (Tailwind v4 breakpoints). The **grid column count comes from the container width**, not the device: `columns = clamp(2, floor(containerWidth / 220px), 7)`. Cards use container queries, so they adapt wherever they're placed.

|                        | Phone `< 640px`                                                                        | Tablet `640–1023px`                                            | Laptop `1024–1439px`              | Desktop `≥ 1440px`                                 |
| ---------------------- | -------------------------------------------------------------------------------------- | -------------------------------------------------------------- | --------------------------------- | -------------------------------------------------- |
| **Navigation**         | Top bar: collection switcher (opens a bottom sheet) + search icon. No sidebar.         | Collapsible sidebar: an icon/emoji rail, expands as an overlay | Full sidebar, 240px               | Full sidebar, 264px                                |
| **Grid**               | 2 columns, 8px gap (Shorts look great at this size)                                    | 3–4 columns                                                    | 4–5 columns                       | 5–7 columns; content max width 1680px, centred     |
| **Saving a link**      | Floating **Paste** button (bottom-right, in thumb reach) + share from other apps (PWA) | Paste button in the header + Ctrl V with a keyboard            | Ctrl V, drag-and-drop, Ctrl K     | Same as laptop                                     |
| **Card actions**       | A `⋯` button is always visible; long-press opens an action sheet                       | `⋯` always visible (touch)                                     | Revealed on hover, plus `⋯`       | Revealed on hover, plus `⋯`                        |
| **Move to collection** | Bottom sheet with search                                                               | Popover                                                        | Drag onto the sidebar, or popover | Same as laptop                                     |
| **Player**             | Full screen; swipe up/down for next/previous; Shorts fill the height                   | Modal, 80% of the width                                        | Modal; ← → for next/previous      | Modal, with a side panel (title, note, collection) |
| **Ctrl K bar**         | Full-screen sheet                                                                      | Centred dialog                                                 | Centred dialog                    | Centred dialog                                     |

**Rules that apply at every size**

- **Detect the input, not the device:** use `@media (hover: hover) and (pointer: fine)` for hover reveals and `(pointer: coarse)` for always-visible controls. A touch laptop or an iPad with a keyboard gets the right behaviour.
- **Touch targets** are at least 44×44px. Body text is at least 16px, which also stops iOS from zooming into inputs.
- **Safe areas:** `env(safe-area-inset-*)` padding for notches and home bars, especially in the installed PWA (`display: standalone`).
- **Landscape phones:** the grid goes to 3–4 columns, and the player hides the top bar.
- **Fluid type** with `clamp()` for headings. No horizontal scrolling at any width down to 320px.
- **Images:** `next/image` with `sizes` that match the column width, so phones download small thumbnails (our WebP is 800px wide; Next generates smaller variants).
- **Performance budget on a mid-range phone:** LCP < 2.5s, CLS < 0.05, INP < 200ms (measured with Lighthouse mobile emulation).

**How it's tested**

- Playwright runs every e2e test in **5 device projects**: iPhone 15 (393×852), Pixel 8 (412×915), iPad (820×1180), laptop (1366×768) and desktop (1920×1080). Each gets a screenshot in light and dark mode.
- Visual snapshot tests for the grid, card states, player and Ctrl K at those sizes catch layout regressions.
- **Real-device check** (private, nothing published): `pnpm dev --hostname 0.0.0.0`, then open `http://<your-PC-IP>:4317` on your phone over home Wi-Fi.

**Masonry:** we store thumbnail dimensions, so a small **deterministic JS column-packer** (shortest column first) works with SSR and has zero layout shift. Add `@supports (display: grid-lanes)` as progressive enhancement. Native Grid Lanes is in Safari 26.4+ but is **not Baseline yet**.

**Card anatomy:** the thumbnail (real aspect ratio, `next/image`), then the title (2 lines), then a meta row with the platform glyph and channel on the left and the relative date on the right. On hover: open, move, copy link, delete. The selected card gets a ring.

**Quality bar:** Lighthouse ≥ 95 on Performance and Accessibility (mobile _and_ desktop), WCAG AA contrast in both themes, and every screen in §9a passes the 5-device Playwright run.

---

## 10. Milestones

Each milestone gets its own Claude session: plan mode → implement → verify → review → commit with a clear message (see §0). Don't start the next one until the "Done when" list passes.

### M0: Foundation

- pnpm workspace, `create-next-app` in `apps/web`, Tailwind v4, shadcn init, Biome, Vitest, Playwright, `.env.example`
- **Done when:** `pnpm dev` shows a page, and `pnpm lint && pnpm typecheck && pnpm test` pass.

### M1: Supabase

- **Supabase cloud dev project (no Docker).** Use the owner's personal account, free plan, project `markly-dev`.
  - The schema lives in `supabase/migrations/*.sql`, written by hand (`supabase db diff` needs Docker, so we don't use it).
  - Apply migrations with `supabase db push` and generate types with `supabase gen types --project-id`.
  - Storage bucket, plus generated types into `packages/shared`.
- The free plan **pauses after ~7 days without activity**. Wake it with one click in the dashboard.
- Auth emails from Supabase's built-in sender only reach members of the Supabase organization (that's the owner). E2E tests therefore get one-time codes from the admin API (`auth.admin.generateLink`) instead of a real inbox.
- `lib/supabase/{client,server,admin}.ts` and `proxy.ts` session refresh
- **Done when:** the migration applies cleanly, and an RLS test proves user A cannot read, update or move-into user B's rows.

### M2: Auth + app shell

- Login (§7a): **Google One Tap** + "Continue with Google" button + email 6-digit code, sign-out, protected `(app)` routes, sidebar shell, theme toggle
- An RLS test with two users proves that user A never sees user B's collections or links
- **Done when:** a logged-out visit redirects to `/login`, and a login lands on Inbox.

### M3: Save flow + metadata pipeline ⭐ the core

- `packages/shared` normalizer + platform detection + **`extractUrls(text|html)`** (with tests on messy WhatsApp-style text); `saveLinks` batch server action (§8a); `after()` enrichment; all resolvers in §8; `safeFetch`; sharp upload; retry cron
- **YouTube first (§8b):** build and test the YouTube parser and resolver _before_ any other platform. Fixtures cover watch, youtu.be, Shorts, live, `t=` timestamps, no-maxres videos and portrait vs. letterboxed Shorts covers.
- **Done when:** Vitest passes on fixtures for every platform, and saving a real YouTube video, a YouTube Short, TikTok, Vimeo and blog URL locally produces a cached WebP thumbnail. A duplicate save returns "already saved". SSRF tests reject `http://127.0.0.1`, `http://169.254.169.254` and redirect-to-private.

### M4: Visual grid + design system

- Tokens, fonts, masonry, card states (pending, ready, typographic, failed), **video card + vertical Short card + in-app player modal (§8b)**, Realtime updates, optimistic insert, infinite scroll (cursor on `created_at`), empty states, dark mode
- **Done when:** pasting a URL shows a skeleton card instantly that becomes the thumbnail without a refresh, with no layout shift (CLS ≈ 0). Screenshots are reviewed in light and dark on all 5 devices in §9a, including the phone top bar, the floating Paste button and the full-screen player.

### M5: Collections

- Create, rename, delete, reorder (fractional `position`), drag card to sidebar, move menu, Inbox
- **Clipboard capture (§8a):** paste-into-current-collection, `Shift` picker, multi-link review sheet, **duplicate → navigate + scroll + highlight the existing card**, "Move here", undo, Paste button, multi-select + `Ctrl/⌘+C` copy out
- **Done when:** a Playwright e2e test covers create, move, rename and delete, with links falling back to Inbox. A second test pastes 1 link and then a 5-link text block into a collection and asserts every link lands there. A third test pastes an already-saved link (as a different URL form, e.g. `youtu.be` vs `watch?v=`) from another collection and asserts the "Link already exists" toast, navigation to the original collection, and the highlighted card in the viewport. A fourth test then copies 3 selected cards and asserts the clipboard holds 3 URLs.

### M6: Search, filters, ⌘K

- `websearch_to_tsquery` search, platform filter chips, collection scope, command palette (paste-to-save, jump, search)
- **Done when:** search returns results in under 150ms on 1,000 seeded links, and every action works from the keyboard alone.

### M7: Capture anywhere + polish

- PWA manifest + `share_target` → `/share`, bookmarklet page, drag-drop URLs onto sidebar collections, WhatsApp chat import, keyboard shortcuts, a11y pass, Lighthouse pass
- **Done when:** sharing from Android Chrome or Instagram into the installed PWA saves a link, and Lighthouse scores ≥ 95.

### M8 (optional): Python yt-dlp fallback

- `services/extractor`: FastAPI `POST /extract`, shared-secret header, `yt_dlp.YoutubeDL({'skip_download':True}).extract_info`, Docker image with Deno + `yt-dlp-ejs`, deployed to Fly.io/Railway, called only when TypeScript resolvers return no image
- Use a **burner** Instagram account's cookies. This can violate Instagram's ToS and the account may be banned, so it's your call.
- **Done when:** a test Instagram Reel that failed in M3 gets a thumbnail.

### M9: Ship

- **Only on the owner's explicit go-ahead.** Hosting provider to be decided then (Vercel, or self-host), plus Supabase production, env vars, auth redirect URLs, cron and backups. The owner chooses whether to add error monitoring.
- **Deploy checklist (free only, prepared 2026-12-12):**
  1. **Vercel (Hobby, free, non-commercial personal use):** sign up with the owner's personal GitHub, import `Saba-Ahmad-sp/markly`, set **Root Directory = `apps/web`** (framework Next.js, pnpm detected from the lockfile). Free address: `markly-<something>.vercel.app`.
  2. **Environment variables in Vercel** (Production + Preview): `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY`, `CRON_SECRET`, `NEXT_PUBLIC_GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` (popup sign-in), optional `YOUTUBE_API_KEY`. Without the Supabase values the app would fall back to local data mode, which doesn't work on Vercel.
  3. **Database:** keep using the `markly-dev` Supabase project (free plan, invite-only personal app). No second project needed.
  4. **Supabase → Authentication → URL Configuration:** Site URL = the Vercel address; add `https://<vercel-address>/auth/callback` to Redirect URLs (keep the localhost entries).
  5. **Google Cloud → Clients → Markly web:** add `https://<vercel-address>` to Authorised JavaScript origins (keep localhost).
  6. **Cron:** `apps/web/vercel.json` runs `/api/cron/enrich` once a day (Hobby allows daily); Vercel sends `CRON_SECRET` as the Bearer token. Day-to-day retries already happen while the app is open (polling).
  7. **Check on the live site:** sign in (code, Google popup, password), save a YouTube link and a Short, Account page, then the phone: open in Android Chrome → Add to home screen → share a YouTube video to Markly. Run Lighthouse.
  8. **Legal pages:** `/privacy` and `/terms` are live and public (needed for Google branding).
- **Google branding:** in Google Auth Platform → Branding, add the Markly logo, the live home page, privacy policy and terms URLs and the authorized domain, then submit for brand verification (free, a few days). Until then Google's consent screen and its "You shared some Google Account data" email show `<project-ref>.supabase.co` instead of "Markly". Keep only Markly's own domain under Authorised domains (not supabase.co), or verification can fail on a name mismatch. No paid Supabase custom domain: the owner wants free services only. The Google popup already says "continue to Markly" (seen 2026-12-12). Brand verification needs a domain you own, and `*.vercel.app` is likely rejected; the free option is an `is-a.dev` subdomain (on the Public Suffix List, TXT records allowed) verified in Search Console. Only worth doing if the post-sign-in Google email still shows the supabase.co address.
- **Done when:** the production URL works end-to-end on desktop and Android.

### Later

v1.1 tags + notes UI · v1.2 AI auto-suggest a collection (Claude Haiku) and a browser extension · v2 Expo app with `expo-share-intent` (iOS + Android share sheet), reusing `packages/shared` and the same Supabase.

---

## 10b. Build status (2026-12-10)

| Milestone                  | State         | Notes                                                                                                                                                                                                                                                          |
| -------------------------- | ------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| M0 Foundation              | ✅ done       | pnpm workspace, Next 16.5, Tailwind 4.3, shadcn on Base UI, Biome, Vitest, Playwright                                                                                                                                                                          |
| M1 Supabase                | ✅ done       | Dev project `markly-dev` (Mumbai). Both migrations applied (init + column-grant hardening, 2026-12-11); allow-list seeded; RLS and storage verified live                                                                                                       |
| M2 Auth + shell            | ✅ built      | Email code, Google popup button + One Tap, optional password + forgot password, Account page, proxy.ts guard, sidebar/rail/top bar. Owner signed in for real with email code and Google on 2026-12-12 (Gmail SMTP, branded templates in `supabase/templates/`) |
| M3 Save + previews         | ✅ done       | Normalizer, YouTube-first resolvers, safeFetch (SSRF), sharp WebP, claim lease, retries; live-tested against YouTube                                                                                                                                           |
| M4 Light-table grid        | ✅ done       | Masonry packer, 4 card states, player, live updates by polling                                                                                                                                                                                                 |
| M5 Collections + clipboard | ✅ done       | Paste routing, review sheet, duplicate jump + marker ring, move, select (mouse, long-press, menu), copy out, undo                                                                                                                                              |
| M6 Search + ⌘K             | ✅ done       | Search (title/channel/note/site), type chips, hide watched, command bar, `/` and 1–9 shortcuts                                                                                                                                                                 |
| M7 Capture anywhere        | 🟡 mostly     | PWA manifest + POST share target, bookmarklet (confirm screen), WhatsApp import. Not yet: real-device Android test, Lighthouse run                                                                                                                             |
| M8 yt-dlp fallback         | ⏸ not started | Owner chose "no" for now (§12)                                                                                                                                                                                                                                 |
| M9 Deploy                  | 🟡 live       | https://mymarkly.vercel.app (Vercel Hobby, deployed 2026-12-12; markly-bay.vercel.app redirects here). Left: Supabase URL config, Google JS origin, phone test, Lighthouse                                                                                     |

**Verification (2026-12-10):** Biome clean · typecheck clean · 83 unit tests · production build · 38 Playwright tests on iPhone 15, Pixel 7, iPad, 1366px laptop and 1920px desktop · two independent review passes (code/security and design/a11y), all findings fixed.

---

## 11. Environment variables

```
NEXT_PUBLIC_SUPABASE_URL=
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=     # safe in the browser
SUPABASE_SECRET_KEY=                       # server only, never import in client code
CRON_SECRET=
YOUTUBE_API_KEY=                           # optional; adds duration + publish date (free quota)
EXTRACTOR_URL=                             # M8
EXTRACTOR_TOKEN=                           # M8
```

---

## 12. Open questions, with the defaults in use until the owner says otherwise

| #   | Question                       | Default (in use now)                                                                                          | Blocks    |
| --- | ------------------------------ | ------------------------------------------------------------------------------------------------------------- | --------- |
| 1   | Name                           | ✅ **Markly** (decided)                                                                                       | —         |
| 2   | Who can sign up                | **Open to everyone** (changed 2026-12-12; was an allow-list). The owner shared it with friends.               | M2        |
| 3   | Login methods                  | **Google + email 6-digit code** (§7a). Passkeys later.                                                        | M2        |
| 4   | Docker                         | **Not used** (owner's choice). Development uses a free Supabase cloud project on a personal account (§0, M1). | —         |
| 5   | Instagram yt-dlp fallback (M8) | **No.** Instagram links get Open Graph or text cards. Revisit if it matters in practice.                      | M8        |
| 6   | Plain-text snippets as cards   | **Links only in v1.** Pasting text with no link shows "No link found in what you pasted."                     | M1 schema |

---

## 13. Decision log

| Date       | Decision                                                                                                                                                                                         | Reason                                                                                                                                                                    |
| ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 2026-12-10 | Web first; mobile in v2                                                                                                                                                                          | User priority                                                                                                                                                             |
| 2026-12-10 | Metadata in TypeScript inside Next.js; Python yt-dlp only as an optional fallback                                                                                                                | One deploy; Instagram oEmbed lost thumbnails in Nov 2025; yt-dlp needs cookies and Deno                                                                                   |
| 2026-12-10 | Async enrichment with `after()` + Realtime                                                                                                                                                       | Saving must feel instant                                                                                                                                                  |
| 2026-12-10 | Public-read thumbnails bucket, server-only writes                                                                                                                                                | CDN caching; content is already public                                                                                                                                    |
| 2026-12-10 | Clipboard-first capture: paste saves into the current collection; batch paste; copy out                                                                                                          | User requirement: "copy and paste links like a clipboard inside collections"                                                                                              |
| 2026-12-10 | Private: nothing published or shared online, personal accounts only, no commits/pushes by Claude; the internet itself is fine                                                                    | Owner requirement (clarified): the office must not see the project                                                                                                        |
| 2026-12-10 | No Docker: dev database is a Supabase cloud project (free, personal account)                                                                                                                     | Owner doesn't want Docker; the internet is fine                                                                                                                           |
| 2026-12-10 | YouTube videos + Shorts are the primary platform                                                                                                                                                 | Owner's main use case; also the most reliable source of thumbnails                                                                                                        |
| 2026-12-10 | shadcn on Base UI + cmdk, sonner, Pragmatic DnD, lucide, nuqs; 2–3 effects from Magic UI / Motion Primitives                                                                                     | Beautiful but owned and restyleable; Pragmatic accepts URLs dragged from other tabs                                                                                       |
| 2026-12-10 | Design direction changed to "light table" (cool neutrals, Archivo, yellow marker)                                                                                                                | The cream/serif/ember look is a generic default; the light-table idea comes from the subject itself                                                                       |
| 2026-12-10 | Supabase Auth: Google (OAuth/OIDC) + email code; passkeys later                                                                                                                                  | Integrates directly with RLS; codes work across devices; Supabase passkeys still beta                                                                                     |
| 2026-12-10 | Responsive spec for phone/tablet/laptop/desktop; 5-device Playwright runs                                                                                                                        | Owner requirement: properly designed for every screen size                                                                                                                |
| 2026-12-10 | Name: Markly                                                                                                                                                                                     | Owner's pick; marker + -ly ties to the light-table design                                                                                                                 |
| 2026-12-10 | Git allowed: personal private GitHub repo; commit after each verified milestone                                                                                                                  | Owner changed the rule                                                                                                                                                    |
| 2026-12-10 | Port 4317 for dev                                                                                                                                                                                | 3000 and 8000 are used by the owner's office projects                                                                                                                     |
| 2026-12-10 | Google One Tap is part of the main login (M2), not an M7 extra                                                                                                                                   | Owner wants the automatic "Continue as …" account pop-up                                                                                                                  |
| 2026-12-10 | Biome over ESLint                                                                                                                                                                                | `next lint` removed in Next 16; one fast tool                                                                                                                             |
| 2026-12-11 | Auth email through custom SMTP (personal Gmail + app password) set in the Supabase dashboard; no email code in the app                                                                           | Built-in Supabase email only reaches org team members, 2/hour, and new free projects cannot edit templates without custom SMTP; same Gmail SMTP approach as CareOps, free |
| 2026-12-12 | Dev server runs Next helper workers as threads (`experimental.workerThreads` in development only)                                                                                                | On the owner's Windows PC the static-paths worker process failed to start (0xC0000142), breaking `/c/[id]` in `pnpm dev`; production builds unchanged                     |
| 2026-12-12 | GitHub repo is public: `Saba-Ahmad-sp/markly`                                                                                                                                                    | Owner's choice, same as their other personal projects; secrets stay out of git (checked before first push)                                                                |
| 2026-12-12 | Optional passwords + Account page (photo, name, password with emailed code, sign out everywhere, delete account)                                                                                 | Owner request; passwords stay optional, codes and Google remain the main ways in                                                                                          |
| 2026-12-12 | Google button is Google's rendered button (popup account chooser) instead of a full-page redirect                                                                                                | Owner wants the "choose an account" popup most apps show; redirect kept as fallback                                                                                       |
| 2026-12-12 | Avatars stored in the existing `thumbnails` bucket under the user's folder, written by the server                                                                                                | Reuses the WebP-only public bucket and owner-prefix rules; no new bucket or migration                                                                                     |
| 2026-12-12 | Illustrated login hero (SVG frames, marker loop, glass labels) replaces the grey tiles                                                                                                           | Owner found plain tiles dull; drawn in-code so no stock images or licences                                                                                                |
| 2026-12-12 | Login hero has one short page-load moment (marker loop draws in 600ms, labels fade in 200ms)                                                                                                     | The page's single signature moment, mirroring the duplicate highlight; static under reduced motion                                                                        |
| 2026-12-12 | Free services only; no Supabase custom domain. "Markly" on Google's screens comes from free brand verification                                                                                   | Owner's rule: free, or a free alternative, or skip the optional extra                                                                                                     |
| 2026-12-12 | No separate One Tap prompt; Google's rendered button shows "Continue as <name>" with photo instead                                                                                               | Same one-click feel the owner asked for, without two FedCM requests racing (they logged AbortError/NetworkError on every click)                                           |
| 2026-12-12 | Live at https://mymarkly.vercel.app (owner picked the name; markly.vercel.app belongs to someone else) on Vercel Hobby (free), same Supabase project                                             | Owner said go ahead; free-only                                                                                                                                            |
| 2026-12-12 | Own "Continue with Google" button (Google brand spec) + GIS code-model popup; `/auth/google` swaps the code for an ID token with `GOOGLE_CLIENT_SECRET`                                          | Google's iframe button flickered while personalising and couldn't be styled; popup still says "continue to Markly"                                                        |
| 2026-12-12 | "Signing you in" panel after any successful sign-in; spinners on every auth button                                                                                                               | Owner saw no feedback between the popup closing and the redirect                                                                                                          |
| 2026-12-12 | Vercel functions pinned to `bom1` (Mumbai); `(app)/loading.tsx` skeleton                                                                                                                         | Functions ran in `iad1` (US) while Supabase is in Mumbai: every query crossed the world; skeleton gives instant feedback on navigation                                    |
| 2026-12-12 | Back button / swipe-back closes the top popup (dialog, sheet, search, player) via one history entry per open overlay (`lib/client/overlay-history.ts`, built into the Dialog and Sheet wrappers) | On phones Back left the site while a popup was open; navigation from a popup waits for its entry to be removed (`afterOverlayCloses`)                                     |
| 2026-12-12 | Every popup has a close (X) button top right, including the search palette and confirm dialogs                                                                                                   | Owner request; consistent and reachable on touch                                                                                                                          |
| 2026-12-12 | Sign-ups open to everyone: allow-list trigger dropped (applied); Google app published "In production" (basic scopes, no logo, no verification needed)                                            | Owner shared the link with friends; free tiers (Supabase, Vercel Hobby, Gmail SMTP ~500/day) cover a small group                                                          |
| 2026-12-12 | Sheet links close the sheet, then navigate (`afterOverlayCloses`); collections sheet focuses its first link only for keyboard users                                                              | Phone taps on collections did nothing: the sheet's history cleanup undid the Link navigation; a focus ring was clipped at the top                                         |
