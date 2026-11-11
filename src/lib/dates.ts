// Date helpers. All formatting uses one fixed locale and time zone so the
// server and every browser show the same text.

export const TIME_ZONE = "Africa/Casablanca";
const LOCALE = "en-US";
const DAY_MS = 86_400_000;
export const HOUR_MS = 3_600_000;

const isoDay = new Intl.DateTimeFormat("en-CA", {
  timeZone: TIME_ZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

/** Midnight (UTC) of the calendar day `date` falls on in the app time zone. */
function calendarDay(date: Date): number {
  return Date.parse(`${isoDay.format(date)}T00:00:00Z`);
}

/** Whole calendar days from `now` to `date` (0 = today, 1 = tomorrow, negative = past). */
export function daysUntil(date: Date, now: Date): number {
  return Math.round((calendarDay(date) - calendarDay(now)) / DAY_MS);
}

export function addDays(date: Date, days: number): Date {
  return new Date(date.getTime() + days * DAY_MS);
}

export function weekday(date: Date): string {
  return new Intl.DateTimeFormat(LOCALE, { timeZone: TIME_ZONE, weekday: "short" }).format(date);
}

export function shortDate(date: Date): string {
  return new Intl.DateTimeFormat(LOCALE, {
    timeZone: TIME_ZONE,
    month: "short",
    day: "numeric",
  }).format(date);
}

export function dateTime(date: Date): string {
  return new Intl.DateTimeFormat(LOCALE, {
    timeZone: TIME_ZONE,
    weekday: "short",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(date);
}

/** Short "when is it due" label: Today, Tomorrow, 2 days, Thu, Nov 24. */
export function dueLabel(date: Date, now: Date): string {
  const days = daysUntil(date, now);
  if (days < 0) return shortDate(date);
  if (days === 0) return "Today";
  if (days === 1) return "Tomorrow";
  if (days <= 3) return `${days} days`;
  if (days <= 6) return weekday(date);
  return shortDate(date);
}

/** Sentence form: "today", "tomorrow", "in 4 days". */
export function inDays(date: Date, now: Date): string {
  const days = daysUntil(date, now);
  if (days <= 0) return "today";
  if (days === 1) return "tomorrow";
  return `in ${days} days`;
}

export function greeting(now: Date): string {
  const hour = Number(
    new Intl.DateTimeFormat("en-GB", {
      timeZone: TIME_ZONE,
      hour: "2-digit",
      hourCycle: "h23",
    }).format(now)
  );
  if (hour < 12) return "Good morning";
  if (hour < 18) return "Good afternoon";
  return "Good evening";
}

/** Value for <input type="datetime-local"> in the app time zone. */
export function toLocalInput(date: Date): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "00";
  return `${get("year")}-${get("month")}-${get("day")}T${get("hour")}:${get("minute")}`;
}

/** Parses a datetime-local value typed in the app time zone. Null when invalid. */
export function fromLocalInput(value: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(value)) return null;
  const asUtc = Date.parse(`${value.slice(0, 16)}:00Z`);
  if (Number.isNaN(asUtc)) return null;
  // Shift by the zone's offset at that moment (Casablanca has DST changes).
  const shown = Date.parse(`${toLocalInput(new Date(asUtc))}:00Z`);
  return new Date(asUtc - (shown - asUtc));
}
