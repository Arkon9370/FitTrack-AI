import { redirect } from "next/navigation";
import { Plus } from "lucide-react";
import { getAuthenticatedUser, createClient } from "@/lib/supabase/server";
import { mapDailyLog, mapProfile } from "@/lib/mappers";
import { daysAgoISODate } from "@/lib/dates";
import { CalorieChart } from "@/components/charts/CalorieChart";
import { WeightChart } from "@/components/charts/WeightChart";
import { Card } from "@/components/ui/Card";
import { LinkButton } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/Loading";
import styles from "./progress.module.css";

export default async function ProgressPage() {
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
    .order("log_date", { ascending: false });
  const dailyLogs = (logRows || []).map(mapDailyLog);

  return (
    <div className={`container ${styles.wrap}`}>
      <div className={styles.header}>
        <div>
          <h1 className={styles.title}>Your progress</h1>
          <p className={styles.subtitle}>Last 30 days</p>
        </div>
        <LinkButton href="/progress/new" variant="accent">
          <Plus size={16} aria-hidden="true" /> Log today
        </LinkButton>
      </div>

      <div className={styles.chartsGrid}>
        <CalorieChart dailyLogs={[...dailyLogs].reverse()} />
        <WeightChart dailyLogs={[...dailyLogs].reverse()} targetWeightKg={profile.targetWeightKg} />
      </div>

      <Card className={styles.historyCard}>
        <h2 className={styles.historyTitle}>Recent entries</h2>
        {dailyLogs.length === 0 ? (
          <EmptyState
            title="No workouts logged yet."
            description="Start your first workout to begin tracking your progress."
            action={<LinkButton href="/progress/new">Log today</LinkButton>}
          />
        ) : (
          <ul className={styles.historyList}>
            {dailyLogs.map((log) => (
              <li key={log.id} className={styles.historyRow}>
                <span className={styles.historyDate}>
                  {new Date(log.logDate).toLocaleDateString(undefined, {
                    weekday: "short",
                    month: "short",
                    day: "numeric",
                  })}
                </span>
                <span className={styles.historyStat}>
                  {log.weightKg !== null ? `${log.weightKg} kg` : "—"}
                </span>
                <span className={styles.historyStat}>{log.caloriesConsumed} kcal in</span>
                <span className={styles.historyStat}>{log.caloriesBurned} kcal out</span>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
