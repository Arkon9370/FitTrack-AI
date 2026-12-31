import { describe, expect, it } from "vitest";
import { calorieChartData, weightChartData } from "@/lib/chartData";
import type { DailyLog } from "@/types";

const log = (logDate: string, weightKg: number | null, consumed: number, burned: number) =>
  ({ id: logDate, logDate, weightKg, caloriesConsumed: consumed, caloriesBurned: burned }) as unknown as DailyLog;

describe("chart data keeps real distances between days", () => {
  it("has one row per day, with gaps for missing days (regression: 20 days drawn as one step)", () => {
    const rows = calorieChartData([log("2026-12-15", 60, 1800, 200), log("2026-12-20", 60, 0, 100)], "2026-12-20", 7);
    expect(rows).toHaveLength(7);
    expect(rows[1]).toEqual({ date: "Dec 15", Consumed: 1800, Burned: 200 });
    expect(rows[2]).toEqual({ date: "Dec 16", Consumed: null, Burned: null });
    // Exercise logged but no food: unknown intake, not zero.
    expect(rows[6]).toEqual({ date: "Dec 20", Consumed: null, Burned: 100 });
  });

  it("ignores logs outside the range", () => {
    expect(calorieChartData([log("2026-12-01", 60, 1800, 0)], "2026-12-20", 7).every((r) => r.Consumed === null)).toBe(true);
  });

  it("weight runs from the first weigh-in to today, whatever the input order", () => {
    const rows = weightChartData([log("2026-12-20", 71, 0, 0), log("2026-12-10", null, 1, 0), log("2026-11-30", 72, 0, 0)], "2026-12-21");
    expect(rows).toHaveLength(22);
    expect(rows[0]).toEqual({ date: "Nov 30", Weight: 72 });
    expect(rows[20].Weight).toBe(71);
    expect(rows.filter((r) => r.Weight !== null)).toHaveLength(2);
    expect(weightChartData([], "2026-12-21")).toEqual([]);
  });
});
