-- Migration 4: atomic, RLS-respecting day save.
--
-- Replaces the multi-request write sequence in POST /api/progress, which
-- zeroed the other total, nulled the stored weight, deleted food before the
-- AI call and ignored delete errors. One function call = one transaction.
--
-- SECURITY INVOKER: every statement runs as the calling user, so the normal
-- RLS policies on daily_logs / exercises / food_entries / profiles apply.

-- Display order for child rows (created_at ties within one insert).
alter table public.exercises
  add column if not exists position smallint not null default 0
    constraint exercises_position_check check (position between 0 and 100);
alter table public.food_entries
  add column if not exists position smallint not null default 0
    constraint food_entries_position_check check (position between 0 and 100);

-- Bound free text at the database too (Zod already limits it).
alter table public.exercises
  add constraint exercises_exercise_name_length check (char_length(exercise_name) between 1 and 100) not valid;
alter table public.food_entries
  add constraint food_entries_food_name_length check (char_length(food_name) between 1 and 150) not valid,
  add constraint food_entries_unit_length check (char_length(unit) between 1 and 30) not valid;

/**
 * save_daily_log
 *
 *   p_log_date       the calendar day being saved
 *   p_update_weight  false = keep the stored weight; true = set it to p_weight_kg (null clears it)
 *   p_weight_kg      kg or null
 *   p_exercises      null = keep stored exercises; array = replace them (may be empty)
 *   p_foods          null = keep stored food (e.g. the AI failed); array = replace (may be empty)
 *
 * Totals are always recalculated from the stored child rows. If the saved
 * weight is the newest logged weight, profiles.current_weight_kg follows it.
 */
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
begin
  if v_user is null then
    raise exception 'not authenticated' using errcode = '28000';
  end if;
  if p_log_date is null then
    raise exception 'log date is required' using errcode = '22023';
  end if;
  -- No time zone is more than 14h ahead of UTC, so nothing valid is later
  -- than UTC today + 1. The app does the exact per-user check.
  if p_log_date > (now() at time zone 'utc')::date + 1 then
    raise exception 'log date is in the future' using errcode = '22023';
  end if;
  if p_exercises is not null and jsonb_typeof(p_exercises) <> 'array' then
    raise exception 'p_exercises must be an array' using errcode = '22023';
  end if;
  if p_foods is not null and jsonb_typeof(p_foods) <> 'array' then
    raise exception 'p_foods must be an array' using errcode = '22023';
  end if;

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

  if p_update_weight and p_weight_kg is not null and not exists (
    select 1 from public.daily_logs l
     where l.user_id = v_user and l.weight_kg is not null and l.log_date > p_log_date
  ) then
    update public.profiles set current_weight_kg = p_weight_kg where user_id = v_user;
  end if;

  return v_log;
end;
$$;

revoke all on function public.save_daily_log(date, boolean, numeric, jsonb, jsonb) from public, anon;
grant execute on function public.save_daily_log(date, boolean, numeric, jsonb, jsonb) to authenticated;

-- One-time backfill: where the newest logged weight was recorded after the
-- profile was last edited, the profile follows it.
update public.profiles p
   set current_weight_kg = latest.weight_kg
  from (
    select distinct on (user_id) user_id, weight_kg, updated_at
      from public.daily_logs
     where weight_kg is not null
     order by user_id, log_date desc
  ) latest
 where latest.user_id = p.user_id
   and latest.updated_at > p.updated_at
   and p.current_weight_kg is distinct from latest.weight_kg;
