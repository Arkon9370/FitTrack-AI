import type { DailyLog } from "@/types";
import { addDays, formatISODate, rangeStart } from "@/lib/dates";

/** Every calendar day from `start` to `end`, inclusive. */
function daysBetween(start: string, end: string): string[] {
  const days: string[] = [];
  for (let d = start; d <= end; d = addDays(d, 1)) days.push(d);
  return days;
}

/**
 * One row per calendar day, so distance on the axis is real time. `null` is a
 * gap. A stored 0 for consumed means no food was logged, not a day of fasting.
 */
export function calorieChartData(logs: DailyLog[], today: string, days: number) {
  const byDate = new Map(logs.map((l) => [l.logDate, l]));
  return daysBetween(rangeStart(today, days), today).map((date) => {
    const log = byDate.get(date);
    return { date: formatISODate(date), Consumed: log?.caloriesConsumed || null, Burned: log ? log.caloriesBurned : null };
  });
}

/** From the first weigh-in in `logs` to today, one row per calendar day. */
export function weightChartData(logs: DailyLog[], today: string) {
  const weights = new Map(logs.filter((l) => l.weightKg !== null && l.logDate <= today).map((l) => [l.logDate, l.weightKg]));
  if (weights.size === 0) return [];
  const first = [...weights.keys()].sort()[0];
  return daysBetween(first, today).map((date) => ({ date: formatISODate(date), Weight: weights.get(date) ?? null }));
}
