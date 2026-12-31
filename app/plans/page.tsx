import { requireProfile, DataLoadError } from "@/lib/supabase/queries";
import { mapFitnessPlan } from "@/lib/mappers";
import { getWeekBounds, todayInTimeZone } from "@/lib/dates";
import { isPlanOutdated } from "@/lib/server/plan";
import { PlanCard } from "@/components/plans/PlanCard";
import { GeneratePlanButton } from "@/components/plans/GeneratePlanButton";
import { Notice } from "@/components/ui/Notice";
import { EmptyState } from "@/components/ui/Loading";
import styles from "./plans.module.css";

export default async function PlansPage() {
  const { user, supabase, profile } = await requireProfile();

  const { data: planRows, error } = await supabase
    .from("fitness_plans")
    .select("*")
    .eq("user_id", user.id)
    .order("week_start", { ascending: false });
  if (error) throw new DataLoadError("plans", error);
  const plans = (planRows || []).map(mapFitnessPlan);

  const { weekStart } = getWeekBounds(todayInTimeZone(profile.timezone));
  const current = plans.find((p) => p.weekStart === weekStart);
  const outdated = !!current && isPlanOutdated(current, profile);

  return (
    <div className={`container ${styles.wrap}`}>
      <div className={styles.header}>
        <div>
          <h1 className={styles.title}>Your fitness plans</h1>
          <p className={styles.subtitle}>
            One plan per week, built from your profile and recent activity and saved until you
            update it.
          </p>
        </div>
        <GeneratePlanButton state={!current ? "none" : outdated ? "outdated" : "current"} />
      </div>

      {outdated ? (
        <Notice>
          Your profile or weight has changed since this week&apos;s plan was made. Update it so the
          calories, meals and workouts match.
        </Notice>
      ) : null}

      {plans.length === 0 ? (
        <EmptyState
          title="You haven't generated a fitness plan yet."
          description="Click the button above to get a personalized weekly workout and meal plan."
        />
      ) : (
        <div className={styles.list}>
          {plans.map((plan) => (
            <PlanCard key={plan.id} plan={plan} outdated={outdated && plan.id === current?.id} />
          ))}
        </div>
      )}
    </div>
  );
}
