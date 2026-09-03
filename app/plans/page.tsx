import { redirect } from "next/navigation";
import { getAuthenticatedUser, createClient } from "@/lib/supabase/server";
import { mapFitnessPlan } from "@/lib/mappers";
import { getWeekBounds } from "@/lib/dates";
import { PlanCard } from "@/components/plans/PlanCard";
import { GeneratePlanButton } from "@/components/plans/GeneratePlanButton";
import { EmptyState } from "@/components/ui/Loading";
import styles from "./plans.module.css";

export default async function PlansPage() {
  const user = await getAuthenticatedUser();
  if (!user) redirect("/login");

  const supabase = await createClient();
  const { data: profile } = await supabase
    .from("profiles")
    .select("id")
    .eq("user_id", user.id)
    .maybeSingle();
  if (!profile) redirect("/onboarding");

  const { data: planRows } = await supabase
    .from("fitness_plans")
    .select("*")
    .eq("user_id", user.id)
    .order("created_at", { ascending: false });
  const plans = (planRows || []).map(mapFitnessPlan);

  const { weekStart } = getWeekBounds();
  const hasCurrentWeekPlan = plans.some((p) => p.weekStart === weekStart);

  return (
    <div className={`container ${styles.wrap}`}>
      <div className={styles.header}>
        <div>
          <h1 className={styles.title}>Your fitness plans</h1>
          <p className={styles.subtitle}>
            One plan is generated per week from your profile and recent activity — saved, not
            regenerated every time you open this page.
          </p>
        </div>
        <GeneratePlanButton hasCurrentWeekPlan={hasCurrentWeekPlan} />
      </div>

      {plans.length === 0 ? (
        <EmptyState
          title="You haven't generated a fitness plan yet."
          description="Click the button above to get a personalized weekly workout and meal plan."
        />
      ) : (
        <div className={styles.list}>
          {plans.map((plan) => (
            <PlanCard key={plan.id} plan={plan} />
          ))}
        </div>
      )}
    </div>
  );
}
