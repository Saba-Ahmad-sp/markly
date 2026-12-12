-- Open sign-ups to everyone (owner's decision, 2026-12-12).
-- Removes the invite-only check on auth.users. The allowed_emails table is kept (unused) so invite-only
-- mode can come back later by re-creating the trigger from 20261210000000_init.sql.
drop trigger if exists enforce_signup_allow_list on auth.users;
drop function if exists public.enforce_signup_allow_list();
