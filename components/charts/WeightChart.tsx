"use client";

import { useMemo } from "react";
import {
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ReferenceLine,
} from "recharts";
import type { DailyLog } from "@/types";
import { formatISODate } from "@/lib/dates";
import { Card } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/Loading";
import styles from "./Charts.module.css";

export function WeightChart({
  dailyLogs,
  targetWeightKg,
}: {
  dailyLogs: DailyLog[];
  targetWeightKg: number;
}) {
  const data = useMemo(
    () =>
      dailyLogs
        .filter((l) => l.weightKg !== null)
        .map((l) => ({
          date: formatISODate(l.logDate),
          Weight: l.weightKg,
        })),
    [dailyLogs]
  );

  return (
    <Card className={styles.chartCard}>
      <div className={styles.chartHeader}>
        <h3 className={styles.chartTitle}>Weight over time</h3>
      </div>

      {data.length > 0 ? (
        <ResponsiveContainer width="100%" height={260}>
          <LineChart data={data} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="var(--color-border)" />
            <XAxis dataKey="date" tick={{ fontSize: 12, fill: "var(--color-ink-muted)" }} />
            <YAxis
              tick={{ fontSize: 12, fill: "var(--color-ink-muted)" }}
              // Always include the target so its reference line is visible.
              domain={[
                (dataMin: number) => Math.floor(Math.min(dataMin, targetWeightKg) - 2),
                (dataMax: number) => Math.ceil(Math.max(dataMax, targetWeightKg) + 2),
              ]}
            />
            <Tooltip
              contentStyle={{
                borderRadius: 10,
                border: "1px solid var(--color-border)",
                fontSize: 13,
              }}
            />
            <Legend wrapperStyle={{ fontSize: 13 }} />
            <ReferenceLine
              y={targetWeightKg}
              stroke="var(--color-gold)"
              strokeDasharray="5 4"
              label={{ value: "Target", position: "insideTopLeft", fontSize: 11, fill: "var(--color-gold)" }}
            />
            <Line type="monotone" dataKey="Weight" stroke="var(--color-primary)" strokeWidth={2.5} dot={{ r: 3 }} />
          </LineChart>
        </ResponsiveContainer>
      ) : (
        <EmptyState
          title="No weight logged yet"
          description="Record today's weight to start seeing your trend against your target."
        />
      )}
    </Card>
  );
}
