-- Migration 3: per-user time zone and optional display name.
--
-- timezone: IANA zone name used to decide the user's "today", week bounds and
-- chart ranges (the app validates it with Intl; the check here only bounds
-- the shape). Existing rows default to UTC until the user saves their profile.
-- display_name: optional greeting name; the app never derives one from email.
alter table public.profiles
  add column if not exists timezone text not null default 'UTC'
    constraint profiles_timezone_check
    check (char_length(timezone) between 1 and 64 and timezone ~ '^[A-Za-z0-9_+/-]+$'),
  add column if not exists display_name text
    constraint profiles_display_name_check
    check (display_name is null or char_length(display_name) between 1 and 50);
