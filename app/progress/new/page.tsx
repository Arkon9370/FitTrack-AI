import { requireProfile } from "@/lib/supabase/queries";
import { isFutureDate, isISODate, todayInTimeZone } from "@/lib/dates";
import { loadDay } from "@/lib/server/day";
import { ProgressForm } from "@/components/progress/ProgressForm";
import styles from "./new.module.css";

export default async function NewProgressPage({ searchParams }: { searchParams: Promise<{ date?: string }> }) {
  const { user, supabase, profile } = await requireProfile();
  const today = todayInTimeZone(profile.timezone);

  const requested = (await searchParams).date;
  const date = isISODate(requested) && !isFutureDate(requested, profile.timezone) ? requested : today;
  const day = await loadDay(supabase, user.id, date);

  return (
    <div className={`container ${styles.wrap}`}>
      <h1 className={styles.title}>{day.dailyLog ? "Edit Your Progress" : "Input Your Progress"}</h1>
      <p className={styles.subtitle}>
        Log the day&apos;s weight, workouts, and meals. Exercise calories are calculated
        deterministically; food is estimated by AI and clearly marked as an estimate.
      </p>
      {/* key: a different date is a different form */}
      <ProgressForm key={date} day={day} today={today} />
    </div>
  );
}
