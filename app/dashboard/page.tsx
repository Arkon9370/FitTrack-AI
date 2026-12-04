import { Flame, Scale, Target, UtensilsCrossed, Dumbbell, ArrowRight } from "lucide-react";
import { requireProfile, DataLoadError } from "@/lib/supabase/queries";
import { mapDailyLog } from "@/lib/mappers";
import { calculateBMI, bmiCategory, calorieTargetForProfile } from "@/lib/calculations/calories";
import { addDays, greetingForHour, hourInTimeZone, todayInTimeZone } from "@/lib/dates";
import { SummaryCard } from "@/components/dashboard/SummaryCard";
import { CalorieChart } from "@/components/charts/CalorieChart";
import { WeightChart } from "@/components/charts/WeightChart";
import { InsightsPanel } from "@/components/dashboard/InsightsPanel";
import { LinkButton } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import styles from "./dashboard.module.css";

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
  const { tdee, target: calorieTarget } = calorieTargetForProfile(profile, currentWeight);

  const greeting = greetingForHour(hourInTimeZone(profile.timezone));
  const name = profile.displayName?.trim();

  return (
    <div className={`container ${styles.wrap}`}>
      <div className={styles.greeting}>
        <div>
          <h1 className={styles.greetingTitle}>
            {name ? `${greeting}, ${name}.` : `${greeting}.`}
          </h1>
          <p className={styles.greetingSubtitle}>Ready to work toward your goal?</p>
        </div>
        <Badge tone="primary">BMI {bmi} · {bmiCategory(bmi)}</Badge>
      </div>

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
        <WeightChart dailyLogs={dailyLogs} targetWeightKg={profile.targetWeightKg} />
      </div>

      <InsightsPanel />
    </div>
  );
}
