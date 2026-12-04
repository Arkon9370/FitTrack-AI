-- Migration 6: safer profile weight sync, and day deletion through an RPC.
--
-- Before: every save_daily_log call that carried a weight copied it to
-- profiles.current_weight_kg whenever no later-dated weight existed. Because
-- the form always sends the weight, re-saving an old day (e.g. to add a
-- snack) overwrote a newer manual profile edit, and back-filling an old day
-- with no later logs replaced the current weight with a month-old one.
-- Clearing or deleting the newest weight left the removed value on the profile.
--
-- Now the profile follows a logged weight only when ALL hold:
--   * the day's weight actually changed in this save,
--   * it is the newest logged weight,
--   * the day is not older than the last profile edit (in the user's zone).
-- When the newest weight is cleared or its day deleted and the profile still
-- shows that value, the profile falls back to the next newest logged weight.

-- User's calendar date of a timestamp, falling back to UTC for an unknown zone.
create or replace function public._user_local_date(p_ts timestamptz, p_tz text)
returns date
language plpgsql
stable
set search_path = ''
as $$
begin
  return (p_ts at time zone p_tz)::date;
exception when others then
  return (p_ts at time zone 'utc')::date;
end;
$$;

-- Shared by save_daily_log and delete_daily_log. SECURITY INVOKER: RLS applies.
create or replace function public._sync_profile_weight(
  p_user uuid,
  p_log_date date,
  p_old_weight numeric,
  p_new_weight numeric
)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_profile public.profiles;
  v_fallback numeric;
begin
  if p_user is distinct from auth.uid() then
    raise exception 'can only sync your own profile' using errcode = '42501';
  end if;
  if p_old_weight is not distinct from p_new_weight then
    return; -- unchanged: never touch the profile
  end if;

  select * into v_profile from public.profiles where user_id = p_user;
  if not found then
    return;
  end if;

  -- Any weight logged on a later day wins over this one.
  if exists (
    select 1 from public.daily_logs l
     where l.user_id = p_user and l.weight_kg is not null and l.log_date > p_log_date
  ) then
    return;
  end if;

  if p_new_weight is not null then
    if p_log_date >= public._user_local_date(v_profile.updated_at, v_profile.timezone) then
      update public.profiles set current_weight_kg = p_new_weight where user_id = p_user;
    end if;
  elsif p_old_weight is not null and v_profile.current_weight_kg = p_old_weight then
    -- The newest weight was removed and the profile was showing it.
    select l.weight_kg into v_fallback
      from public.daily_logs l
     where l.user_id = p_user and l.weight_kg is not null
     order by l.log_date desc
     limit 1;
    if v_fallback is not null then
      update public.profiles set current_weight_kg = v_fallback where user_id = p_user;
    end if;
  end if;
end;
$$;

revoke all on function public._sync_profile_weight(uuid, date, numeric, numeric) from public, anon, authenticated;
revoke all on function public._user_local_date(timestamptz, text) from public, anon, authenticated;
-- Callable only from the invoker functions below (which run as authenticated).
grant execute on function public._sync_profile_weight(uuid, date, numeric, numeric) to authenticated;
grant execute on function public._user_local_date(timestamptz, text) to authenticated;

create or replace function public.save_daily_log(
  p_log_date date,
  p_update_weight boolean,
  p_weight_kg numeric,
  p_exercises jsonb default null,
  p_foods jsonb default null
)
returns public.daily_logs
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_log public.daily_logs;
  v_old_weight numeric;
begin
  if v_user is null then
    raise exception 'not authenticated' using errcode = '28000';
  end if;
  if p_log_date is null then
    raise exception 'log date is required' using errcode = '22023';
  end if;
  if p_log_date > (now() at time zone 'utc')::date + 1 then
    raise exception 'log date is in the future' using errcode = '22023';
  end if;
  if p_exercises is not null and jsonb_typeof(p_exercises) <> 'array' then
    raise exception 'p_exercises must be an array' using errcode = '22023';
  end if;
  if p_foods is not null and jsonb_typeof(p_foods) <> 'array' then
    raise exception 'p_foods must be an array' using errcode = '22023';
  end if;

  select l.weight_kg into v_old_weight
    from public.daily_logs l
   where l.user_id = v_user and l.log_date = p_log_date;

  insert into public.daily_logs as d (user_id, log_date, weight_kg)
  values (v_user, p_log_date, case when p_update_weight then p_weight_kg end)
  on conflict (user_id, log_date) do update
    set weight_kg = case when p_update_weight then p_weight_kg else d.weight_kg end,
        updated_at = now()
  returning * into v_log;

  if p_exercises is not null then
    delete from public.exercises where daily_log_id = v_log.id;
    insert into public.exercises
      (daily_log_id, position, exercise_name, sets, reps, duration_minutes, intensity, estimated_calories)
    select v_log.id, (x.ord - 1)::smallint, e.exercise_name, e.sets, e.reps, e.duration_minutes,
           e.intensity, e.estimated_calories
    from jsonb_array_elements(p_exercises) with ordinality as x(elem, ord)
    cross join lateral jsonb_to_record(x.elem) as e(
      exercise_name text, sets smallint, reps smallint, duration_minutes numeric,
      intensity text, estimated_calories integer
    );
  end if;

  if p_foods is not null then
    delete from public.food_entries where daily_log_id = v_log.id;
    insert into public.food_entries
      (daily_log_id, position, food_name, quantity, unit, estimated_calories,
       protein_g, carbohydrates_g, fat_g, confidence)
    select v_log.id, (x.ord - 1)::smallint, f.food_name, f.quantity, f.unit, f.estimated_calories,
           f.protein_g, f.carbohydrates_g, f.fat_g, f.confidence
    from jsonb_array_elements(p_foods) with ordinality as x(elem, ord)
    cross join lateral jsonb_to_record(x.elem) as f(
      food_name text, quantity numeric, unit text, estimated_calories integer,
      protein_g numeric, carbohydrates_g numeric, fat_g numeric, confidence text
    );
  end if;

  update public.daily_logs d
     set calories_burned = coalesce((select sum(e.estimated_calories) from public.exercises e where e.daily_log_id = d.id), 0),
         calories_consumed = coalesce((select sum(f.estimated_calories) from public.food_entries f where f.daily_log_id = d.id), 0)
   where d.id = v_log.id
  returning * into v_log;

  if p_update_weight then
    perform public._sync_profile_weight(v_user, p_log_date, v_old_weight, p_weight_kg);
  end if;

  return v_log;
end;
$$;

revoke all on function public.save_daily_log(date, boolean, numeric, jsonb, jsonb) from public, anon;
grant execute on function public.save_daily_log(date, boolean, numeric, jsonb, jsonb) to authenticated;

/** Deletes the caller's day (children cascade) and resyncs the profile weight. Returns false if nothing was there. */
create or replace function public.delete_daily_log(p_log_date date)
returns boolean
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_old_weight numeric;
  v_deleted boolean;
begin
  if v_user is null then
    raise exception 'not authenticated' using errcode = '28000';
  end if;

  delete from public.daily_logs l
   where l.user_id = v_user and l.log_date = p_log_date
  returning l.weight_kg, true into v_old_weight, v_deleted;

  if not coalesce(v_deleted, false) then
    return false;
  end if;
  perform public._sync_profile_weight(v_user, p_log_date, v_old_weight, null);
  return true;
end;
$$;

revoke all on function public.delete_daily_log(date) from public, anon;
grant execute on function public.delete_daily_log(date) to authenticated;
