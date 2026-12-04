-- Migration 1: RLS policy fixes.
--
-- * fitness_plans had no UPDATE policy, so the plan upsert used by
--   "Regenerate This Week's Plan" (INSERT ... ON CONFLICT DO UPDATE) was
--   rejected by RLS.
-- * exercises / food_entries UPDATE policies had USING but no WITH CHECK, so
--   a row could be re-parented to a daily_log the user does not own.

drop policy if exists "fitness_plans_update_own" on public.fitness_plans;
create policy "fitness_plans_update_own" on public.fitness_plans
  for update
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "exercises_update_own" on public.exercises;
create policy "exercises_update_own" on public.exercises
  for update
  using (
    exists (
      select 1 from public.daily_logs dl
      where dl.id = exercises.daily_log_id and dl.user_id = auth.uid()
    )
  )
  with check (
    exists (
      select 1 from public.daily_logs dl
      where dl.id = exercises.daily_log_id and dl.user_id = auth.uid()
    )
  );

drop policy if exists "food_entries_update_own" on public.food_entries;
create policy "food_entries_update_own" on public.food_entries
  for update
  using (
    exists (
      select 1 from public.daily_logs dl
      where dl.id = food_entries.daily_log_id and dl.user_id = auth.uid()
    )
  )
  with check (
    exists (
      select 1 from public.daily_logs dl
      where dl.id = food_entries.daily_log_id and dl.user_id = auth.uid()
    )
  );
