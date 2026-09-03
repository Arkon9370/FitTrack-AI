import { redirect } from "next/navigation";
import { Flame, Scale, Target, UtensilsCrossed, Dumbbell, ArrowRight } from "lucide-react";
import { getAuthenticatedUser, createClient } from "@/lib/supabase/server";
import { mapDailyLog, mapProfile } from "@/lib/mappers";
import { calculateBMI, bmiCategory, calculateBMR, calculateTDEE, estimateCalorieTarget } from "@/lib/calculations/calories";
import { daysAgoISODate } from "@/lib/dates";
import { SummaryCard } from "@/components/dashboard/SummaryCard";
import { CalorieChart } from "@/components/charts/CalorieChart";
import { WeightChart } from "@/components/charts/WeightChart";
import { InsightsPanel } from "@/components/dashboard/InsightsPanel";
import { LinkButton } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import styles from "./dashboard.module.css";

export default async function DashboardPage() {
  const user = await getAuthenticatedUser();
  if (!user) redirect("/login");

  const supabase = await createClient();
  const { data: profileRow } = await supabase
    .from("profiles")
    .select("*")
    .eq("user_id", user.id)
    .maybeSingle();

  if (!profileRow) redirect("/onboarding");
  const profile = mapProfile(profileRow);

  const since = daysAgoISODate(30);
  const { data: logRows } = await supabase
    .from("daily_logs")
    .select("*")
    .eq("user_id", user.id)
    .gte("log_date", since)
    .order("log_date", { ascending: true });
  const dailyLogs = (logRows || []).map(mapDailyLog);

  const today = new Date().toISOString().slice(0, 10);
  const todayLog = dailyLogs.find((l) => l.logDate === today);
  const latestWeightLog = [...dailyLogs].reverse().find((l) => l.weightKg !== null);
  const currentWeight = latestWeightLog?.weightKg ?? profile.currentWeightKg;

  const bmi = calculateBMI(currentWeight, profile.heightCm);
  const bmr = calculateBMR(currentWeight, profile.heightCm, profile.age, profile.gender);
  const tdee = calculateTDEE(bmr, profile.activityLevel);
  const calorieTarget = estimateCalorieTarget(tdee, profile.fitnessGoal);

  const hour = new Date().getHours();
  const greeting = hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";
  const firstName = user.email?.split("@")[0] ?? "there";

  return (
    <div className={`container ${styles.wrap}`}>
      <div className={styles.greeting}>
        <div>
          <h1 className={styles.greetingTitle}>
            {greeting}, {firstName}.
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
        <CalorieChart dailyLogs={dailyLogs} />
        <WeightChart dailyLogs={dailyLogs} targetWeightKg={profile.targetWeightKg} />
      </div>

      <InsightsPanel />
    </div>
  );
}
