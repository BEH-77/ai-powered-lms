import { HOUR_MS } from "@/lib/dates";

// FR-033: opted-in students get a reminder 48 hours before an assessment.

export const REMINDER_WINDOW_HOURS = 48;

/** True when `at` is still ahead and no more than 48 hours away. */
export function dueForReminder(at: Date, now: Date): boolean {
  const ahead = at.getTime() - now.getTime();
  return ahead > 0 && ahead <= REMINDER_WINDOW_HOURS * HOUR_MS;
}
