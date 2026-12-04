-- Migration 5: per-user daily AI quotas, insight cache, nutrition preview cache.

-- =========================================================
-- AI quotas
-- =========================================================
-- Limits live in the database so a client cannot pass its own. Change them
-- with an UPDATE in a new migration (or the SQL editor).
create table if not exists public.ai_limits (
  kind text primary key check (kind in ('nutrition', 'insights', 'plan')),
  daily_limit integer not null check (daily_limit between 1 and 10000)
);

insert into public.ai_limits (kind, daily_limit) values
  ('nutrition', 40),  -- nutrition preview + progress saves that need new estimates
  ('insights', 10),   -- cache misses only
  ('plan', 5)         -- plan generations, including forced regenerations
on conflict (kind) do nothing;

alter table public.ai_limits enable row level security;
drop policy if exists "ai_limits_read" on public.ai_limits;
create policy "ai_limits_read" on public.ai_limits for select to authenticated using (true);
revoke insert, update, delete, truncate on public.ai_limits from anon, authenticated;

-- One counter row per user, UTC day and kind. Users may read their own
-- counters; there are deliberately no INSERT/UPDATE/DELETE policies and the
-- table privileges are revoked, so nobody can reset or lower a counter
-- through the API. Only consume_ai_quota() writes here.
create table if not exists public.ai_usage (
  user_id uuid not null references auth.users (id) on delete cascade,
  usage_date date not null,
  kind text not null references public.ai_limits (kind),
  count integer not null default 0 check (count >= 0),
  primary key (user_id, usage_date, kind)
);

alter table public.ai_usage enable row level security;
drop policy if exists "ai_usage_select_own" on public.ai_usage;
create policy "ai_usage_select_own" on public.ai_usage
  for select using (auth.uid() = user_id);
revoke insert, update, delete, truncate on public.ai_usage from anon, authenticated;

/**
 * consume_ai_quota(kind) — atomically take one unit of today's (UTC) quota
 * for the calling user. Returns allowed=false (without incrementing) once
 * the limit is reached.
 *
 * SECURITY DEFINER is required because callers have no write access to
 * ai_usage. It is safe because: the user id comes only from auth.uid() (never
 * a parameter), the limit comes from ai_limits (never a parameter), the only
 * write is "+1 for the caller", search_path is empty, and anon cannot execute it.
 */
create or replace function public.consume_ai_quota(p_kind text)
returns table (allowed boolean, used integer, daily_limit integer)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_limit integer;
  v_today date := (now() at time zone 'utc')::date;
  v_count integer;
begin
  if v_user is null then
    raise exception 'not authenticated' using errcode = '28000';
  end if;

  select l.daily_limit into v_limit from public.ai_limits l where l.kind = p_kind;
  if v_limit is null then
    raise exception 'unknown quota kind %', p_kind using errcode = '22023';
  end if;

  -- The row lock taken by ON CONFLICT DO UPDATE serializes concurrent calls.
  insert into public.ai_usage as u (user_id, usage_date, kind, count)
  values (v_user, v_today, p_kind, 1)
  on conflict (user_id, usage_date, kind) do update
    set count = u.count + 1
    where u.count < v_limit
  returning u.count into v_count;

  if v_count is null then
    select u.count into v_count from public.ai_usage u
     where u.user_id = v_user and u.usage_date = v_today and u.kind = p_kind;
    return query select false, v_count, v_limit;
  else
    return query select true, v_count, v_limit;
  end if;
end;
$$;

revoke all on function public.consume_ai_quota(text) from public, anon;
grant execute on function public.consume_ai_quota(text) to authenticated;

-- =========================================================
-- Insight cache
-- =========================================================
-- One row per user. input_hash is a hash of exactly what would be sent to the
-- model (logs, workout count, goal); when any log changes, the hash changes
-- and the cache misses. Users can only touch their own row, and it only
-- affects what they themselves see.
create table if not exists public.insight_cache (
  user_id uuid primary key references auth.users (id) on delete cascade,
  input_hash text not null check (char_length(input_hash) between 1 and 128),
  insights jsonb not null check (jsonb_typeof(insights) = 'array'),
  generated_at timestamptz not null default now()
);

alter table public.insight_cache enable row level security;
drop policy if exists "insight_cache_select_own" on public.insight_cache;
create policy "insight_cache_select_own" on public.insight_cache
  for select using (auth.uid() = user_id);
drop policy if exists "insight_cache_insert_own" on public.insight_cache;
create policy "insight_cache_insert_own" on public.insight_cache
  for insert with check (auth.uid() = user_id);
drop policy if exists "insight_cache_update_own" on public.insight_cache;
create policy "insight_cache_update_own" on public.insight_cache
  for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
drop policy if exists "insight_cache_delete_own" on public.insight_cache;
create policy "insight_cache_delete_own" on public.insight_cache
  for delete using (auth.uid() = user_id);

-- =========================================================
-- Nutrition estimate cache (preview → save)
-- =========================================================
-- POST /api/nutrition stores each estimate here, keyed by the normalized
-- "quantity|unit|name" text, so saving the same food afterwards reuses it
-- without another AI call and without trusting numbers sent by the browser.
-- A user can only read/write their own rows (they can already write their
-- own food_entries), so this cannot affect anyone else.
create table if not exists public.nutrition_estimates (
  user_id uuid not null references auth.users (id) on delete cascade,
  description_key text not null check (char_length(description_key) between 1 and 200),
  estimated_calories integer not null check (estimated_calories between 0 and 5000),
  protein_g numeric(6, 1) not null check (protein_g between 0 and 500),
  carbohydrates_g numeric(6, 1) not null check (carbohydrates_g between 0 and 1000),
  fat_g numeric(6, 1) not null check (fat_g between 0 and 500),
  confidence text not null check (confidence in ('low', 'medium', 'high')),
  created_at timestamptz not null default now(),
  primary key (user_id, description_key)
);

alter table public.nutrition_estimates enable row level security;
drop policy if exists "nutrition_estimates_select_own" on public.nutrition_estimates;
create policy "nutrition_estimates_select_own" on public.nutrition_estimates
  for select using (auth.uid() = user_id);
drop policy if exists "nutrition_estimates_insert_own" on public.nutrition_estimates;
create policy "nutrition_estimates_insert_own" on public.nutrition_estimates
  for insert with check (auth.uid() = user_id);
drop policy if exists "nutrition_estimates_update_own" on public.nutrition_estimates;
create policy "nutrition_estimates_update_own" on public.nutrition_estimates
  for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
drop policy if exists "nutrition_estimates_delete_own" on public.nutrition_estimates;
create policy "nutrition_estimates_delete_own" on public.nutrition_estimates
  for delete using (auth.uid() = user_id);
