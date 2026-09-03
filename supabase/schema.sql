-- FitTrack AI — database schema
-- Run this in the Supabase SQL editor (or via `supabase db push`).
-- Safe to re-run: uses IF NOT EXISTS / OR REPLACE where practical.

create extension if not exists "pgcrypto";

-- =========================================================
-- profiles
-- =========================================================
create table if not exists public.profiles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  age smallint not null check (age between 13 and 100),
  gender text not null check (gender in ('male', 'female', 'other')),
  height_cm numeric(5, 1) not null check (height_cm between 90 and 250),
  current_weight_kg numeric(5, 1) not null check (current_weight_kg between 25 and 350),
  target_weight_kg numeric(5, 1) not null check (target_weight_kg between 25 and 350),
  activity_level text not null check (
    activity_level in ('sedentary', 'lightly_active', 'moderately_active', 'very_active')
  ),
  fitness_goal text not null check (
    fitness_goal in ('lose_weight', 'maintain_weight', 'gain_weight', 'build_muscle', 'improve_fitness')
  ),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id)
);

create index if not exists idx_profiles_user_id on public.profiles (user_id);

-- =========================================================
-- daily_logs
-- =========================================================
create table if not exists public.daily_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  log_date date not null,
  weight_kg numeric(5, 1) check (weight_kg is null or weight_kg between 25 and 350),
  calories_consumed integer not null default 0 check (calories_consumed >= 0),
  calories_burned integer not null default 0 check (calories_burned >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, log_date)
);

create index if not exists idx_daily_logs_user_date on public.daily_logs (user_id, log_date desc);

-- =========================================================
-- exercises
-- =========================================================
create table if not exists public.exercises (
  id uuid primary key default gen_random_uuid(),
  daily_log_id uuid not null references public.daily_logs (id) on delete cascade,
  exercise_name text not null,
  sets smallint check (sets is null or sets between 0 and 50),
  reps smallint check (reps is null or reps between 0 and 500),
  duration_minutes numeric(6, 1) check (duration_minutes is null or duration_minutes between 0 and 600),
  intensity text not null check (intensity in ('light', 'moderate', 'vigorous')),
  estimated_calories integer not null default 0 check (estimated_calories >= 0),
  created_at timestamptz not null default now()
);

create index if not exists idx_exercises_daily_log_id on public.exercises (daily_log_id);

-- =========================================================
-- food_entries
-- =========================================================
create table if not exists public.food_entries (
  id uuid primary key default gen_random_uuid(),
  daily_log_id uuid not null references public.daily_logs (id) on delete cascade,
  food_name text not null,
  quantity numeric(7, 2) not null check (quantity > 0),
  unit text not null,
  estimated_calories integer not null default 0 check (estimated_calories >= 0),
  protein_g numeric(6, 1) not null default 0 check (protein_g >= 0),
  carbohydrates_g numeric(6, 1) not null default 0 check (carbohydrates_g >= 0),
  fat_g numeric(6, 1) not null default 0 check (fat_g >= 0),
  confidence text not null default 'medium' check (confidence in ('low', 'medium', 'high')),
  created_at timestamptz not null default now()
);

create index if not exists idx_food_entries_daily_log_id on public.food_entries (daily_log_id);

-- =========================================================
-- fitness_plans
-- =========================================================
create table if not exists public.fitness_plans (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  week_start date not null,
  week_end date not null,
  goal text not null,
  calorie_target integer not null check (calorie_target between 1000 and 6000),
  plan_json jsonb not null,
  created_at timestamptz not null default now(),
  unique (user_id, week_start)
);

create index if not exists idx_fitness_plans_user_id on public.fitness_plans (user_id, created_at desc);

-- =========================================================
-- updated_at triggers
-- =========================================================
create or replace function public.set_updated_at()
returns trigger as $$
begin
  new.updated_at = now();
  return new;
end;
$$ language plpgsql;

drop trigger if exists trg_profiles_updated_at on public.profiles;
create trigger trg_profiles_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();

drop trigger if exists trg_daily_logs_updated_at on public.daily_logs;
create trigger trg_daily_logs_updated_at
  before update on public.daily_logs
  for each row execute function public.set_updated_at();

-- =========================================================
-- Row Level Security
-- Every table is isolated per-user via auth.uid(). Ownership is always
-- derived from the authenticated session — never from client-supplied
-- user_id/daily_log_id values (enforced below with `using`/`with check`,
-- and for child tables via a subquery against the parent's user_id).
-- =========================================================

alter table public.profiles enable row level security;
alter table public.daily_logs enable row level security;
alter table public.exercises enable row level security;
alter table public.food_entries enable row level security;
alter table public.fitness_plans enable row level security;

-- profiles
drop policy if exists "profiles_select_own" on public.profiles;
create policy "profiles_select_own" on public.profiles
  for select using (auth.uid() = user_id);

drop policy if exists "profiles_insert_own" on public.profiles;
create policy "profiles_insert_own" on public.profiles
  for insert with check (auth.uid() = user_id);

drop policy if exists "profiles_update_own" on public.profiles;
create policy "profiles_update_own" on public.profiles
  for update using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "profiles_delete_own" on public.profiles;
create policy "profiles_delete_own" on public.profiles
  for delete using (auth.uid() = user_id);

-- daily_logs
drop policy if exists "daily_logs_select_own" on public.daily_logs;
create policy "daily_logs_select_own" on public.daily_logs
  for select using (auth.uid() = user_id);

drop policy if exists "daily_logs_insert_own" on public.daily_logs;
create policy "daily_logs_insert_own" on public.daily_logs
  for insert with check (auth.uid() = user_id);

drop policy if exists "daily_logs_update_own" on public.daily_logs;
create policy "daily_logs_update_own" on public.daily_logs
  for update using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "daily_logs_delete_own" on public.daily_logs;
create policy "daily_logs_delete_own" on public.daily_logs
  for delete using (auth.uid() = user_id);

-- exercises (ownership derived from parent daily_logs.user_id)
drop policy if exists "exercises_select_own" on public.exercises;
create policy "exercises_select_own" on public.exercises
  for select using (
    exists (
      select 1 from public.daily_logs dl
      where dl.id = exercises.daily_log_id and dl.user_id = auth.uid()
    )
  );

drop policy if exists "exercises_insert_own" on public.exercises;
create policy "exercises_insert_own" on public.exercises
  for insert with check (
    exists (
      select 1 from public.daily_logs dl
      where dl.id = exercises.daily_log_id and dl.user_id = auth.uid()
    )
  );

drop policy if exists "exercises_update_own" on public.exercises;
create policy "exercises_update_own" on public.exercises
  for update using (
    exists (
      select 1 from public.daily_logs dl
      where dl.id = exercises.daily_log_id and dl.user_id = auth.uid()
    )
  );

drop policy if exists "exercises_delete_own" on public.exercises;
create policy "exercises_delete_own" on public.exercises
  for delete using (
    exists (
      select 1 from public.daily_logs dl
      where dl.id = exercises.daily_log_id and dl.user_id = auth.uid()
    )
  );

-- food_entries (ownership derived from parent daily_logs.user_id)
drop policy if exists "food_entries_select_own" on public.food_entries;
create policy "food_entries_select_own" on public.food_entries
  for select using (
    exists (
      select 1 from public.daily_logs dl
      where dl.id = food_entries.daily_log_id and dl.user_id = auth.uid()
    )
  );

drop policy if exists "food_entries_insert_own" on public.food_entries;
create policy "food_entries_insert_own" on public.food_entries
  for insert with check (
    exists (
      select 1 from public.daily_logs dl
      where dl.id = food_entries.daily_log_id and dl.user_id = auth.uid()
    )
  );

drop policy if exists "food_entries_update_own" on public.food_entries;
create policy "food_entries_update_own" on public.food_entries
  for update using (
    exists (
      select 1 from public.daily_logs dl
      where dl.id = food_entries.daily_log_id and dl.user_id = auth.uid()
    )
  );

drop policy if exists "food_entries_delete_own" on public.food_entries;
create policy "food_entries_delete_own" on public.food_entries
  for delete using (
    exists (
      select 1 from public.daily_logs dl
      where dl.id = food_entries.daily_log_id and dl.user_id = auth.uid()
    )
  );

-- fitness_plans
drop policy if exists "fitness_plans_select_own" on public.fitness_plans;
create policy "fitness_plans_select_own" on public.fitness_plans
  for select using (auth.uid() = user_id);

drop policy if exists "fitness_plans_insert_own" on public.fitness_plans;
create policy "fitness_plans_insert_own" on public.fitness_plans
  for insert with check (auth.uid() = user_id);

drop policy if exists "fitness_plans_delete_own" on public.fitness_plans;
create policy "fitness_plans_delete_own" on public.fitness_plans
  for delete using (auth.uid() = user_id);
