import { Flame, Scale, Target, UtensilsCrossed, Dumbbell, ArrowRight } from "lucide-react";
import { requireProfile, DataLoadError } from "@/lib/supabase/queries";
import { mapDailyLog } from "@/lib/mappers";
import { ADULT_AGE, calculateBMI, bmiCategory, calorieTargetForProfile, isUnderweightAdult, type TargetAdjustment } from "@/lib/calculations/calories";
import { addDays, greetingForHour, hourInTimeZone, todayInTimeZone } from "@/lib/dates";
import { SummaryCard } from "@/components/dashboard/SummaryCard";
import { CalorieChart } from "@/components/charts/CalorieChart";
import { WeightChart } from "@/components/charts/WeightChart";
import { InsightsPanel } from "@/components/dashboard/InsightsPanel";
import { LinkButton } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { Notice } from "@/components/ui/Notice";
import styles from "./dashboard.module.css";

const ADJUSTMENT_TEXT: Record<TargetAdjustment, string> = {
  underweight:
    "Your BMI is below the healthy range, so your calorie target keeps your weight steady instead of lowering it. Please talk to a doctor or dietitian before trying to lose weight.",
  goal_reached:
    "You are already at or past your target weight, so your calorie target now keeps your weight steady. You can set a new goal in your profile.",
  minor:
    "Because you are under 18, your calorie target covers what your body needs and never includes a cut or a surplus. A doctor can help with weight goals.",
};

export default async function DashboardPage() {
  const { user, supabase, profile } = await requireProfile();

  const today = todayInTimeZone(profile.timezone);
  const { data: logRows, error } = await supabase
    .from("daily_logs")
    .select("*")
    .eq("user_id", user.id)
    .gte("log_date", addDays(today, -29))
    .lte("log_date", today)
    .order("log_date", { ascending: true });
  if (error) throw new DataLoadError("daily logs", error);
  const dailyLogs = (logRows || []).map(mapDailyLog);

  const todayLog = dailyLogs.find((l) => l.logDate === today);
  // profiles.current_weight_kg is kept in sync with the newest logged weight.
  const currentWeight = profile.currentWeightKg;

  const bmi = calculateBMI(currentWeight, profile.heightCm);
  const { tdee, target: calorieTarget, adjustment } = calorieTargetForProfile(profile, currentWeight);

  const underweight = isUnderweightAdult(profile.age, profile.heightCm, currentWeight);
  const notice = adjustment
    ? ADJUSTMENT_TEXT[adjustment]
    : underweight
      ? "Your BMI is below the healthy range. If that is new or unplanned, please talk to a doctor or dietitian."
      : null;

  const greeting = greetingForHour(hourInTimeZone(profile.timezone));
  const name = profile.displayName?.trim();

  return (
    <div className={`container ${styles.wrap}`}>
      <div className={styles.greeting}>
        <div>
          <h1 className={styles.greetingTitle}>
            {name ? `${greeting}, ${name}.` : `${greeting}.`}
          </h1>
          <p className={styles.greetingSubtitle}>{notice ? "Here is where you are today." : "Ready to work toward your goal?"}</p>
        </div>
        <Badge tone="primary">BMI {bmi}{profile.age >= ADULT_AGE ? ` · ${bmiCategory(bmi)}` : ""}</Badge>
      </div>

      {notice ? <Notice>{notice}</Notice> : null}

      <div className={styles.summaryGrid}>
        <SummaryCard icon={Scale} label="Current Weight" value={`${currentWeight} kg`} tone="primary" />
        <SummaryCard icon={Target} label="Target Weight" value={`${profile.targetWeightKg} kg`} tone="gold" />
        <SummaryCard
          icon={UtensilsCrossed}
          label="Calories Consumed"
          value={`${todayLog?.caloriesConsumed ?? 0}`}
          sublabel="today"
          tone="accent"
        />
        <SummaryCard
          icon={Flame}
          label="Calories Burned"
          value={`${todayLog?.caloriesBurned ?? 0}`}
          sublabel="today"
          tone="accent"
        />
        <SummaryCard
          icon={Dumbbell}
          label="Daily Calorie Target"
          value={`~${calorieTarget}`}
          sublabel={`TDEE ${tdee} kcal`}
          tone="primary"
        />
      </div>

      <div className={styles.actions}>
        <LinkButton href="/progress/new" size="lg" variant="accent">
          Input Your Progress <ArrowRight size={18} aria-hidden="true" />
        </LinkButton>
        <LinkButton href="/plans" size="lg" variant="primary">
          Suggest My Fitness Plan
        </LinkButton>
      </div>

      <div className={styles.chartsGrid}>
        <CalorieChart dailyLogs={dailyLogs} today={today} />
        <WeightChart dailyLogs={dailyLogs} targetWeightKg={profile.targetWeightKg} today={today} />
      </div>

      <InsightsPanel />
    </div>
  );
}
