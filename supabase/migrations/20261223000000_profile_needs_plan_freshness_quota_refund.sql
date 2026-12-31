-- Migration 7: dietary needs on the profile, plan freshness, quota refunds,
-- smaller AI limits for anonymous demo visitors.

-- =========================================================
-- What a plan must respect
-- =========================================================
alter table public.profiles
  add column if not exists dietary_preference text not null default 'none'
    constraint profiles_dietary_preference_check
    check (dietary_preference in ('none', 'vegetarian', 'eggetarian', 'vegan', 'pescatarian')),
  add column if not exists allergies text
    constraint profiles_allergies_length check (char_length(allergies) between 1 and 200),
  add column if not exists injuries text
    constraint profiles_injuries_length check (char_length(injuries) between 1 and 200);

-- Fingerprint of the profile fields a plan was built from. When it no longer
-- matches the profile, the plan is out of date. Null for older plans.
alter table public.fitness_plans
  add column if not exists profile_key text
    constraint fitness_plans_profile_key_length check (char_length(profile_key) between 1 and 128);

-- =========================================================
-- Quota: failed AI calls no longer cost the user
-- =========================================================
alter table public.ai_usage
  add column if not exists refunded integer not null default 0
    constraint ai_usage_refunded_check check (refunded >= 0);

-- Daily limit for the caller. Anonymous (demo) sessions get a quarter, since
-- anyone can create one without an email address.
create or replace function public._ai_daily_limit(p_kind text)
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select case
           when coalesce((nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'is_anonymous')::boolean, false)
             then greatest(1, l.daily_limit / 4)
           else l.daily_limit
         end
    from public.ai_limits l
   where l.kind = p_kind
$$;
revoke all on function public._ai_daily_limit(text) from public, anon, authenticated;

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

  v_limit := public._ai_daily_limit(p_kind);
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

/**
 * refund_ai_quota(kind) — give back one unit after a failed AI call.
 *
 * The app runs as the user and holds no service key, so a user could call this
 * directly. Refunds are therefore capped at one day's limit: the most anyone
 * can reach is twice the daily limit, and a long outage cannot trigger endless
 * retries either. Returns false when there is nothing (more) to refund.
 */
create or replace function public.refund_ai_quota(p_kind text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
begin
  if v_user is null then
    raise exception 'not authenticated' using errcode = '28000';
  end if;
  update public.ai_usage u
     set count = u.count - 1, refunded = u.refunded + 1
   where u.user_id = v_user
     and u.usage_date = (now() at time zone 'utc')::date
     and u.kind = p_kind
     and u.count > 0
     and u.refunded < public._ai_daily_limit(p_kind);
  return found;
end;
$$;

revoke all on function public.refund_ai_quota(text) from public, anon;
grant execute on function public.refund_ai_quota(text) to authenticated;
