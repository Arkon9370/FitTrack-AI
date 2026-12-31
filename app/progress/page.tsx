import Link from "next/link";
import { Plus } from "lucide-react";
import { requireProfile, DataLoadError } from "@/lib/supabase/queries";
import { mapDailyLog } from "@/lib/mappers";
import { addDays, formatISODate, todayInTimeZone } from "@/lib/dates";
import { CalorieChart } from "@/components/charts/CalorieChart";
import { WeightChart } from "@/components/charts/WeightChart";
import { Card } from "@/components/ui/Card";
import { LinkButton } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/Loading";
import styles from "./progress.module.css";

export default async function ProgressPage() {
  const { user, supabase, profile } = await requireProfile();
  const today = todayInTimeZone(profile.timezone);

  const { data: logRows, error } = await supabase
    .from("daily_logs")
    .select("*")
    .eq("user_id", user.id)
    .gte("log_date", addDays(today, -29))
    .lte("log_date", today)
    .order("log_date", { ascending: false });
  if (error) throw new DataLoadError("daily logs", error);
  const dailyLogs = (logRows || []).map(mapDailyLog);
  const ascending = [...dailyLogs].reverse();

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
        <CalorieChart dailyLogs={ascending} today={today} />
        <WeightChart dailyLogs={ascending} targetWeightKg={profile.targetWeightKg} today={today} />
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
              <li key={log.id}>
                <Link href={`/progress/${log.logDate}`} className={styles.historyRow}>
                  <span className={styles.historyDate}>
                    {formatISODate(log.logDate, { weekday: "short", month: "short", day: "numeric" })}
                  </span>
                  <span className={styles.historyStat}>
                    {log.weightKg !== null ? `${log.weightKg} kg` : "—"}
                  </span>
                  <span className={styles.historyStat}>{log.caloriesConsumed} kcal in</span>
                  <span className={styles.historyStat}>{log.caloriesBurned} kcal out</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
