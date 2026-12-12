# AGENTS.md

Rules for any AI coding agent working in this repo (Claude Code, Codex, Cursor…).
Keep this file short. Add a rule only when an agent made a mistake that the rule would have prevented.

## Project

**Markly**: a personal visual link vault. You paste a link (mostly YouTube videos and Shorts) and it becomes a card with a permanent thumbnail, sorted into collections.

- **What and in which order:** `PLAN.md` is the source of truth. Read the relevant section before starting any task.
- **Picture of the system:** `docs/system-design.html`
- **Scope now:** the web app only (`apps/web`). The mobile Expo app comes later and will reuse `packages/shared`.

## Hard rules (never break these)

1. **Private, nothing published.** The project must stay invisible to the owner's office. Never create artifacts, shared docs, gists or any shareable page. Git is fine: commit and push only to the owner's **personal** GitHub repo `Saba-Ahmad-sp/markly` (never a work org). The repo is **public** by the owner's choice (like their other personal projects), so never commit secrets, `.env*` files (except `.env.example`) or personal emails. The internet is fine for docs, packages and APIs. The only thing that ever becomes public is the finished website, when the owner says "deploy".
2. **Never touch secrets.** Don't read, print or edit `.env*` files except `.env.example`. `SUPABASE_SECRET_KEY` is server-only: never import it in a file reachable from client code, and never prefix it with `NEXT_PUBLIC_`.
3. **Schema changes only through migrations** in `supabase/migrations/`. Every table has RLS enabled, with `using` **and** `with check` policies using `(select auth.uid()) = user_id`.
4. **Every server-side fetch of a user-supplied URL goes through `lib/extract/safe-fetch.ts`.** No raw `fetch(userUrl)` anywhere.
5. **Don't add a dependency** without saying why in your reply. Check PLAN.md §5/§5a first; the library may already have been chosen or deliberately rejected.
6. **Don't invent versions or APIs.** If unsure about a library's current API, read its docs or its installed types in `node_modules` before writing code.

## Commands

Run from the repo root (pnpm workspaces). These exist from milestone M0 onward.

```
pnpm dev              # Next.js on http://localhost:4317 (port 4317: 3000/8000 are the owner's other projects)
pnpm build            # production build (also type-checks)
pnpm typecheck        # tsc --noEmit across the workspace
pnpm lint             # biome check .
pnpm format           # biome check --write .
pnpm test             # vitest run (unit)
pnpm test:e2e         # playwright test (needs pnpm dev + the dev project)
pnpm db:push          # supabase db push: apply new migrations to the dev project
pnpm db:types         # supabase gen types: regenerate packages/shared/src/database.types.ts
```
Database: the Supabase **cloud dev project** (personal account, no Docker). Write migrations by hand in `supabase/migrations/`; `supabase db diff` needs Docker, so it isn't used. If the project was paused (after ~7 idle days), wake it in the dashboard.

## Definition of done (every task)

A task is finished only when **all** of these pass. Report the actual output; don't claim success without it.

1. `pnpm typecheck && pnpm lint && pnpm test` pass.
2. New logic has a unit test (parsers, normalizers and resolvers always do, using fixtures, never the live network).
3. UI changes: check on all 5 sizes in PLAN.md §9a: phone (393px), large phone (412px), tablet (820px), laptop (1366px) and desktop (1920px). Check light **and** dark mode, and confirm there's no horizontal scroll down to 320px.
4. The milestone's "Done when" list in PLAN.md is met, and its checkbox is ticked.
5. If a decision changed, add a row to the PLAN.md decision log (§13).

## Stack facts that trip agents up (Dec 2026)

- **Next.js 16**: auth/session middleware lives in `proxy.ts` and exports `proxy` (_not_ `middleware.ts`). `next lint` is gone; we use Biome. Turbopack is the default.
- **Never run `pnpm build` into `.next` while the owner's `pnpm dev` is running**: it wipes the folder and kills their server. For a build check use `NEXT_DIST_DIR=.next-e2e pnpm build`. Changing `next.config.ts` also restarts `pnpm dev`.
- **Supabase keys**: `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` (browser) and `SUPABASE_SECRET_KEY` (server). The old `anon` / `service_role` names are legacy, so don't use them.
- **Supabase clients**: `lib/supabase/client.ts` (browser), `server.ts` (Server Components/Actions, cookie-based via `@supabase/ssr`), `admin.ts` (secret key, server-only, used by the enricher). Server code uses `supabase.auth.getUser()` (verified), never `getSession()`, to trust identity.
- **shadcn/ui uses Base UI** (`@base-ui/react`), not Radix. Check the component source in `components/ui/` before assuming Radix props like `asChild`.
- **Tailwind v4**: tokens live in CSS (`@theme` in `app/globals.css`). There is no `tailwind.config.js`.
- **Zod 4** and **React 19.3**: use `useActionState` / `useOptimistic`, not old patterns.
- **YouTube**: dedupe on `video_id`, not on URL. Shorts thumbnails: `oar2.jpg` only if sharp reports portrait, else crop `hqdefault.jpg` to 9:16 (PLAN.md §8b).
- **Instagram oEmbed has no thumbnails** since Nov 2025. Don't build on it.

## Code conventions

- TypeScript strict. No `any`; use `unknown` + zod at boundaries (server actions, route handlers, fetched JSON).
- Server Components by default; add `"use client"` only for interactivity, and keep client components small (leaf islands).
- Mutations are **Server Actions** in `lib/actions/*`. Each one validates input with zod, gets the user from `auth.getUser()`, and returns a typed result `{ ok: true, data } | { ok: false, error }` rather than throwing to the UI.
- Pure, reusable logic (URL normalization, platform detection, `extractUrls`, zod schemas, DB types) goes in `packages/shared`, with no Next.js or React imports, so the mobile app can reuse it.
- Files: `kebab-case.ts`. Components: `PascalCase` exports. One component per file in `components/`.
- Imports: `@/…` inside `apps/web`, `@markly/shared` for the shared package.
- Errors the user sees: plain sentences that say what happened and what to do ("Couldn't reach YouTube. The link is saved; the preview will retry."). No apologies, no codes.

## Design rules (PLAN.md §9, "light table")

- Use tokens only: no raw hex values or arbitrary Tailwind colours in components. Exceptions: third-party brand marks that must keep official colours (the Google "G" in `login-form.tsx`), and `public/` icons.
- The yellow `marker` colour is for **attention only**: selection, the duplicate highlight, the paste target and the primary button. Never decoration.
- One font family (Archivo): condensed bold for titles, normal width for UI. No serif, and no monospace for labels.
- Card radius 6px, controls 8px, dialogs 12px. No shadows at rest.
- Every card state is designed: pending, ready, text-only (no image), failed. Never show a broken image.
- Motion 150–220ms ease-out, only in response to an action (or the single duplicate-highlight moment). Always respect `prefers-reduced-motion`.
- **Responsive (PLAN.md §9a):** build mobile-first. Grid columns come from the container width. Use `(hover: hover) and (pointer: fine)` for hover-only UI; touch devices always see a `⋯` button. Touch targets are at least 44px. Respect safe-area insets. Phones get a top bar, a floating Paste button, bottom sheets and a full-screen player.
- Accessibility: visible keyboard focus everywhere, WCAG AA contrast in both themes, every action reachable by keyboard, `alt` text on thumbnails (the video title).

## Repo map

```
apps/web/            Next.js app (app/, components/, lib/actions, lib/extract, lib/supabase, proxy.ts)
packages/shared/     normalizer, platform detection, extractUrls, zod schemas, DB types
supabase/            migrations/, seed.sql, config.toml
services/extractor/  optional Python yt-dlp fallback (milestone M8 only)
docs/                system-design.html
PLAN.md              spec, milestones, decisions
```

## When unsure

Stop and ask rather than guess when: a change would alter the schema in a way PLAN.md doesn't describe, touch auth or RLS policies, add a paid or online service, or delete user data.
