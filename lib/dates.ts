/**
 * All calendar-date handling lives here.
 *
 * Rules:
 * - A log date is a plain calendar date string "YYYY-MM-DD". It is never
 *   turned into a `Date` at local midnight (that shifts by the runtime's
 *   offset); arithmetic is done on UTC-midnight `Date`s and formatted back
 *   with UTC getters / `timeZone: "UTC"`, so it is offset-free.
 * - "Today", "this week" and "the current hour" depend on *the user's* IANA
 *   time zone (profiles.timezone), never on the server's or UTC.
 */

export const DEFAULT_TIME_ZONE = "UTC";

/** Earliest log date the app accepts. */
export const MIN_LOG_DATE = "2000-01-01";

const ISO_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

export const WEEKDAYS = [
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
  "Sunday",
] as const;

export function isValidTimeZone(tz: unknown): tz is string {
  if (typeof tz !== "string" || tz.length === 0 || tz.length > 64) return false;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

/**
 * Some ICU builds (e.g. Chromium's) still report legacy link names. Show and
 * store the current IANA names; both forms work with Intl.
 */
const LEGACY_ZONE_NAMES: Record<string, string> = {
  "Asia/Calcutta": "Asia/Kolkata",
  "Asia/Saigon": "Asia/Ho_Chi_Minh",
  "Asia/Katmandu": "Asia/Kathmandu",
  "Asia/Rangoon": "Asia/Yangon",
  "Europe/Kiev": "Europe/Kyiv",
  "America/Buenos_Aires": "America/Argentina/Buenos_Aires",
  "Atlantic/Faeroe": "Atlantic/Faroe",
  "Pacific/Truk": "Pacific/Chuuk",
  "Pacific/Ponape": "Pacific/Pohnpei",
  "Pacific/Enderbury": "Pacific/Kanton",
};

export function canonicalTimeZone(tz: string): string {
  return LEGACY_ZONE_NAMES[tz] ?? tz;
}

/** Returns `tz` when it is a valid IANA zone, otherwise UTC. */
export function resolveTimeZone(tz: string | null | undefined): string {
  return isValidTimeZone(tz) ? tz : DEFAULT_TIME_ZONE;
}

/** True for a real calendar date in YYYY-MM-DD form (rejects 2026-02-30). */
export function isISODate(value: unknown): value is string {
  if (typeof value !== "string") return false;
  const m = ISO_DATE_RE.exec(value);
  if (!m) return false;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const date = new Date(Date.UTC(y, mo - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === mo - 1 && date.getUTCDate() === d;
}

function toUTCDate(iso: string): Date {
  if (!isISODate(iso)) throw new RangeError(`Invalid ISO date: ${iso}`);
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

function fromUTCDate(date: Date): string {
  const y = String(date.getUTCFullYear()).padStart(4, "0");
  const m = String(date.getUTCMonth() + 1).padStart(2, "0");
  const d = String(date.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function zonedParts(timeZone: string, now: Date) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: resolveTimeZone(timeZone),
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    hourCycle: "h23",
  }).formatToParts(now);
  const get = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((p) => p.type === type)?.value ?? "";
  return { year: get("year"), month: get("month"), day: get("day"), hour: Number(get("hour")) };
}

/** The calendar date it currently is in `timeZone`, as YYYY-MM-DD. */
export function todayInTimeZone(timeZone: string, now: Date = new Date()): string {
  const { year, month, day } = zonedParts(timeZone, now);
  return `${year}-${month}-${day}`;
}

/** The current hour (0–23) in `timeZone`. */
export function hourInTimeZone(timeZone: string, now: Date = new Date()): number {
  return zonedParts(timeZone, now).hour % 24;
}

export function addDays(iso: string, days: number): string {
  const d = toUTCDate(iso);
  d.setUTCDate(d.getUTCDate() + days);
  return fromUTCDate(d);
}

/** Monday..Sunday bounds of the week containing `iso`. */
export function getWeekBounds(iso: string): { weekStart: string; weekEnd: string } {
  const d = toUTCDate(iso);
  const day = d.getUTCDay(); // 0 = Sunday
  const diffToMonday = day === 0 ? -6 : 1 - day;
  const weekStart = addDays(iso, diffToMonday);
  return { weekStart, weekEnd: addDays(weekStart, 6) };
}

/** English weekday name ("Monday"…) of a calendar date. */
export function weekdayOf(iso: string): (typeof WEEKDAYS)[number] {
  const day = toUTCDate(iso).getUTCDay();
  return WEEKDAYS[(day + 6) % 7];
}

export function isFutureDate(iso: string, timeZone: string, now: Date = new Date()): boolean {
  return iso > todayInTimeZone(timeZone, now);
}

/** Inclusive start date of an N-day window ending today (N=7 → today and the 6 days before). */
export function rangeStart(today: string, days: number): string {
  return addDays(today, -(Math.max(1, days) - 1));
}

/**
 * Formats a calendar date for display without any time-zone shift. The
 * locale is fixed (the UI is English) so server-rendered and hydrated text match.
 */
export function formatISODate(
  iso: string,
  options: Intl.DateTimeFormatOptions = { month: "short", day: "numeric" },
  locale = "en-US"
): string {
  return new Intl.DateTimeFormat(locale, { ...options, timeZone: "UTC" }).format(toUTCDate(iso));
}

export function greetingForHour(hour: number): string {
  if (hour < 5) return "Good evening";
  if (hour < 12) return "Good morning";
  if (hour < 18) return "Good afternoon";
  return "Good evening";
}
