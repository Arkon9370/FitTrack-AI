"use client";

import { useMemo, useState } from "react";
import {
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from "recharts";
import type { DailyLog } from "@/types";
import { calorieChartData } from "@/lib/chartData";
import { Card } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/Loading";
import styles from "./Charts.module.css";

const RANGE_OPTIONS = [7, 14, 30] as const;

/**
 * `today` is the user's calendar date computed on the server from their
 * profile time zone, so the window never depends on the browser's clock or
 * offset. Every day in the range has its place on the axis; days without a log
 * are gaps in the lines.
 */
export function CalorieChart({ dailyLogs, today }: { dailyLogs: DailyLog[]; today: string }) {
  const [range, setRange] = useState<(typeof RANGE_OPTIONS)[number]>(14);

  const data = useMemo(() => calorieChartData(dailyLogs, today, range), [dailyLogs, range, today]);
  const hasData = data.some((d) => d.Consumed || d.Burned);

  return (
    <Card className={styles.chartCard}>
      <div className={styles.chartHeader}>
        <h3 className={styles.chartTitle}>Calories consumed vs. burned</h3>
        <div className={styles.rangeToggle} role="group" aria-label="Chart date range">
          {RANGE_OPTIONS.map((r) => (
            <button
              key={r}
              type="button"
              className={[styles.rangeButton, r === range ? styles.rangeButtonActive : ""].join(" ")}
              onClick={() => setRange(r)}
              aria-pressed={r === range}
            >
              {r}d
            </button>
          ))}
        </div>
      </div>

      {hasData ? (
        <ResponsiveContainer width="100%" height={280}>
          <LineChart data={data} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="var(--color-border)" />
            <XAxis dataKey="date" tick={{ fontSize: 12, fill: "var(--color-ink-muted)" }} />
            <YAxis tick={{ fontSize: 12, fill: "var(--color-ink-muted)" }} />
            <Tooltip
              contentStyle={{
                borderRadius: 10,
                border: "1px solid var(--color-border)",
                fontSize: 13,
              }}
            />
            <Legend wrapperStyle={{ fontSize: 13 }} />
            <Line type="monotone" dataKey="Consumed" stroke="var(--color-gold)" strokeWidth={2.5} dot={{ r: 2.5 }} />
            <Line type="monotone" dataKey="Burned" stroke="var(--color-accent)" strokeWidth={2.5} dot={{ r: 2.5 }} />
          </LineChart>
        </ResponsiveContainer>
      ) : (
        <EmptyState
          title="No progress yet"
          description="Start logging your meals and workouts to see your progress here."
        />
      )}
    </Card>
  );
}
