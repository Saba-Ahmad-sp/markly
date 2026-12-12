-- Security fix from code review (2026-12-10):
-- Signed-in users could UPDATE any column of their own links via the Data API, including
-- thumbnail_path. The server's admin client later deleted that path, so a user could point it
-- at another user's file. Users may now only write the columns the app actually lets them change;
-- everything else is written by the server (service_role) only.

revoke insert, update on public.links from authenticated;

grant insert (user_id, collection_id, url, normalized_url, platform, media_kind, video_id, start_seconds, created_at)
  on public.links to authenticated;

grant update (collection_id, note, watched_at, status, attempts, last_error)
  on public.links to authenticated;

-- Collections: users only ever set these.
revoke insert, update on public.collections from authenticated;
grant insert (user_id, name, emoji, position) on public.collections to authenticated;
grant update (name, emoji, position) on public.collections to authenticated;
