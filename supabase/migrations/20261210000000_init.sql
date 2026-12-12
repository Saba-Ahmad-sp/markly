-- Markly: initial schema (PLAN.md §7, §7a, §8b)
-- Every table: RLS on, policies with USING and WITH CHECK, explicit grants
-- (the project does not grant API access to new tables automatically).

-- ---------------------------------------------------------------- types
create type public.platform as enum ('youtube','instagram','tiktok','x','vimeo','reddit','web');
create type public.enrich_status as enum ('pending','ready','failed');

-- ---------------------------------------------------------------- helpers
create or replace function public.set_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at = now();
  return new;
end $$;

-- ---------------------------------------------------------------- collections
create table public.collections (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name        text not null check (char_length(name) between 1 and 80),
  emoji       text check (emoji is null or char_length(emoji) <= 16),
  position    double precision not null default 0,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (id, user_id)
);
create unique index collections_user_name_uidx on public.collections (user_id, lower(name));
create index collections_user_position_idx on public.collections (user_id, position);
create trigger collections_updated_at before update on public.collections
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------- links
create table public.links (
  id               uuid primary key default gen_random_uuid(),
  user_id          uuid not null default auth.uid() references auth.users(id) on delete cascade,
  collection_id    uuid,
  url              text not null check (char_length(url) <= 4096),
  normalized_url   text not null check (char_length(normalized_url) <= 4096),
  platform         public.platform not null default 'web',
  title            text,
  description      text,
  site_name        text,
  author_name      text,
  favicon_url      text,
  thumbnail_path   text,
  thumb_width      int,
  thumb_height     int,
  dominant_color   text,
  note             text check (note is null or char_length(note) <= 2000),
  media_kind       text check (media_kind in ('video','short','live','page')),
  video_id         text,
  duration_seconds int,
  start_seconds    int,
  published_at     timestamptz,
  channel_name     text,
  channel_url      text,
  watched_at       timestamptz,
  status           public.enrich_status not null default 'pending',
  attempts         int not null default 0,
  last_error       text,
  search           tsvector generated always as (
                     to_tsvector('simple',
                       coalesce(title,'') || ' ' || coalesce(description,'') || ' ' ||
                       coalesce(note,'') || ' ' || coalesce(site_name,'') || ' ' ||
                       coalesce(author_name,'') || ' ' || coalesce(channel_name,''))
                   ) stored,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  unique (user_id, normalized_url),
  -- a link can only point at a collection owned by the same user
  foreign key (collection_id, user_id) references public.collections (id, user_id)
    on delete set null (collection_id)
);
create index links_user_created_idx on public.links (user_id, created_at desc, id desc);
create index links_collection_idx   on public.links (collection_id);
create index links_search_idx       on public.links using gin (search);
create index links_pending_idx      on public.links (status, updated_at) where status = 'pending';
create index links_kind_idx         on public.links (user_id, platform, media_kind);
-- the same YouTube video saved as /watch, youtu.be or /shorts is still one link
create unique index links_user_video_uidx on public.links (user_id, video_id) where video_id is not null;
create trigger links_updated_at before update on public.links
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------- row level security
alter table public.collections enable row level security;
alter table public.links       enable row level security;

create policy "own collections" on public.collections for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "own links" on public.links for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

grant usage on type public.platform, public.enrich_status to authenticated, service_role;
grant select, insert, update, delete on public.collections, public.links to authenticated;
grant all on public.collections, public.links to service_role;

-- ---------------------------------------------------------------- sign-up allow-list (§7a)
-- If this table has any rows, only listed emails can create an account.
create table public.allowed_emails (
  email      text primary key check (email = lower(email)),
  created_at timestamptz not null default now()
);
alter table public.allowed_emails enable row level security; -- no policies: not readable via the API
grant all on public.allowed_emails to service_role;

create or replace function public.enforce_signup_allow_list() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.allowed_emails)
     and not exists (select 1 from public.allowed_emails where email = lower(new.email)) then
    raise exception 'This email is not on the Markly invite list.' using errcode = '42501';
  end if;
  return new;
end $$;
revoke all on function public.enforce_signup_allow_list() from public, anon, authenticated;

create trigger enforce_signup_allow_list before insert on auth.users
  for each row execute function public.enforce_signup_allow_list();

-- ---------------------------------------------------------------- thumbnails bucket (§7)
-- Public read (random paths; thumbnails of public videos), writes only with the secret key.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('thumbnails', 'thumbnails', true, 2097152, array['image/webp'])
on conflict (id) do nothing;
