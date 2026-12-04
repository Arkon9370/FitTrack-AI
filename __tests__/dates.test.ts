import { describe, expect, it } from "vitest";
import {
  addDays,
  formatISODate,
  getWeekBounds,
  greetingForHour,
  hourInTimeZone,
  isFutureDate,
  isISODate,
  isValidTimeZone,
  rangeStart,
  resolveTimeZone,
  todayInTimeZone,
  weekdayOf,
} from "@/lib/dates";

const KOLKATA = "Asia/Kolkata"; // UTC+05:30, no DST

describe("todayInTimeZone (regression: UTC 'today' put early-morning IST entries on the previous day)", () => {
  it("is already the next day in Kolkata at 00:01 IST (18:31 UTC the day before)", () => {
    const now = new Date("2026-12-03T18:31:00Z"); // 2026-12-04 00:01 IST
    expect(todayInTimeZone(KOLKATA, now)).toBe("2026-12-04");
    expect(todayInTimeZone("UTC", now)).toBe("2026-12-03");
  });
  it("is still the same day at 23:59 IST", () => {
    const now = new Date("2026-12-04T18:29:00Z"); // 2026-12-04 23:59 IST
    expect(todayInTimeZone(KOLKATA, now)).toBe("2026-12-04");
  });
  it("covers the 05:29 IST case from the bug report", () => {
    const now = new Date("2026-12-03T23:59:00Z"); // 2026-12-04 05:29 IST
    expect(todayInTimeZone(KOLKATA, now)).toBe("2026-12-04");
  });
  it("handles negative offsets and DST", () => {
    // 2026-03-08 is the US DST switch; 03:30 UTC is 22:30 EST on the 7th.
    expect(todayInTimeZone("America/New_York", new Date("2026-03-08T03:30:00Z"))).toBe("2026-03-07");
    expect(todayInTimeZone("America/New_York", new Date("2026-03-08T12:00:00Z"))).toBe("2026-03-08");
    expect(todayInTimeZone("Pacific/Kiritimati", new Date("2026-12-31T10:30:00Z"))).toBe("2027-01-01");
  });
  it("falls back to UTC for an invalid zone", () => {
    expect(todayInTimeZone("Not/AZone", new Date("2026-12-03T23:00:00Z"))).toBe("2026-12-03");
  });
});

describe("hourInTimeZone / greeting (regression: greeting used the server's clock)", () => {
  it("uses the user's local hour", () => {
    const now = new Date("2026-12-04T02:00:00Z"); // 07:30 IST
    expect(hourInTimeZone(KOLKATA, now)).toBe(7);
    expect(greetingForHour(hourInTimeZone(KOLKATA, now))).toBe("Good morning");
    expect(greetingForHour(hourInTimeZone("UTC", now))).toBe("Good evening");
  });
  it("reports midnight as hour 0", () => {
    expect(hourInTimeZone(KOLKATA, new Date("2026-12-03T18:30:00Z"))).toBe(0);
  });
});

describe("getWeekBounds", () => {
  it("returns Monday..Sunday for a mid-week date", () => {
    expect(getWeekBounds("2026-12-03")).toEqual({ weekStart: "2026-11-30", weekEnd: "2026-12-06" });
  });
  it("treats Sunday as the last day of the week", () => {
    expect(getWeekBounds("2026-12-06")).toEqual({ weekStart: "2026-11-30", weekEnd: "2026-12-06" });
  });
  it("treats Monday as the first day", () => {
    expect(getWeekBounds("2026-12-07")).toEqual({ weekStart: "2026-12-07", weekEnd: "2026-12-13" });
  });
  it("crosses month and year boundaries", () => {
    expect(getWeekBounds("2027-01-01")).toEqual({ weekStart: "2026-12-28", weekEnd: "2027-01-03" });
  });
  it("switches week at local midnight Sunday→Monday in Kolkata, not at UTC midnight", () => {
    const sundayNightUtc = new Date("2026-12-06T18:29:00Z"); // Sun 23:59 IST
    const mondayMorningUtc = new Date("2026-12-06T18:31:00Z"); // Mon 00:01 IST, still Sunday in UTC
    expect(getWeekBounds(todayInTimeZone(KOLKATA, sundayNightUtc)).weekStart).toBe("2026-11-30");
    expect(getWeekBounds(todayInTimeZone(KOLKATA, mondayMorningUtc)).weekStart).toBe("2026-12-07");
    expect(getWeekBounds(todayInTimeZone("UTC", mondayMorningUtc)).weekStart).toBe("2026-11-30");
  });
});

describe("date arithmetic and formatting without time-zone shifts", () => {
  it("adds days across DST and leap years", () => {
    expect(addDays("2026-03-07", 1)).toBe("2026-03-08");
    expect(addDays("2028-02-28", 1)).toBe("2028-02-29");
    expect(addDays("2026-01-01", -1)).toBe("2025-12-31");
  });
  it("computes inclusive chart range starts", () => {
    expect(rangeStart("2026-12-04", 7)).toBe("2026-11-28");
    expect(rangeStart("2026-12-04", 1)).toBe("2026-12-04");
  });
  it("formats the stored calendar day, not the previous day (regression: new Date('YYYY-MM-DD') in UTC-x)", () => {
    expect(formatISODate("2026-12-04")).toBe("Dec 4");
    expect(formatISODate("2026-01-01", { year: "numeric", month: "long", day: "numeric" })).toBe("January 1, 2026");
  });
  it("names weekdays", () => {
    expect(weekdayOf("2026-11-30")).toBe("Monday");
    expect(weekdayOf("2026-12-06")).toBe("Sunday");
  });
});

describe("validation helpers", () => {
  it("accepts only real calendar dates", () => {
    expect(isISODate("2026-12-04")).toBe(true);
    expect(isISODate("2028-02-29")).toBe(true);
    expect(isISODate("2026-02-29")).toBe(false);
    expect(isISODate("2026-13-01")).toBe(false);
    expect(isISODate("12/04/2026")).toBe(false);
    expect(isISODate(20261204)).toBe(false);
  });
  it("validates IANA zones", () => {
    expect(isValidTimeZone(KOLKATA)).toBe(true);
    expect(isValidTimeZone("UTC")).toBe(true);
    expect(isValidTimeZone("Mars/Olympus")).toBe(false);
    expect(isValidTimeZone("")).toBe(false);
    expect(resolveTimeZone(null)).toBe("UTC");
  });
  it("flags future dates relative to the user's today", () => {
    const now = new Date("2026-12-03T19:00:00Z"); // 2026-12-04 00:30 IST
    expect(isFutureDate("2026-12-04", KOLKATA, now)).toBe(false);
    expect(isFutureDate("2026-12-04", "UTC", now)).toBe(true);
    expect(isFutureDate("2026-12-05", KOLKATA, now)).toBe(true);
  });
});

describe("canonicalTimeZone (Chromium reports Asia/Calcutta)", () => {
  it("maps legacy names to current IANA names that still validate", async () => {
    const { canonicalTimeZone } = await import("@/lib/dates");
    expect(canonicalTimeZone("Asia/Calcutta")).toBe("Asia/Kolkata");
    expect(canonicalTimeZone("Europe/Kiev")).toBe("Europe/Kyiv");
    expect(canonicalTimeZone("Asia/Tokyo")).toBe("Asia/Tokyo");
    for (const tz of ["Asia/Kolkata", "Europe/Kyiv", "Asia/Ho_Chi_Minh", "Pacific/Kanton"]) expect(isValidTimeZone(tz)).toBe(true);
  });
});
