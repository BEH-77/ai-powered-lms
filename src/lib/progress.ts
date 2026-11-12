import { average, ratingFor, type Rating } from "@/lib/rating";

// Progress over time (WF-07, FR-029, FR-031): weekly mastery, and which
// concepts improved from Weak. Pure functions over the stored measurements.

export const PROGRESS_WEEKS = 6;
const WEEK_MS = 7 * 86_400_000;

export type Measurement = { conceptId: string; value: number; recordedAt: Date };

/** The moments the last `weeks` weeks end at, oldest first; the last one is `now`. */
export function weekEnds(now: Date, weeks = PROGRESS_WEEKS): Date[] {
  return Array.from(
    { length: weeks },
    (_, i) => new Date(now.getTime() - (weeks - 1 - i) * WEEK_MS)
  );
}

/** The mastery in force at a moment: the latest measurement up to then. */
export function valueAt(measurements: Measurement[], at: Date): number | null {
  let found: Measurement | null = null;
  for (const m of measurements) {
    if (m.recordedAt.getTime() > at.getTime()) continue;
    if (!found || m.recordedAt.getTime() >= found.recordedAt.getTime()) found = m;
  }
  return found ? found.value : null;
}

export type WeekPoint = {
  /** "Week 1" … "Week 6"; the last week is the current one. */
  label: string;
  start: Date;
  end: Date;
  /** Average mastery over the concepts rated by then, or null when none was. */
  average: number | null;
  /** How many concepts had a measurement by the end of the week. */
  rated: number;
};

/** Average mastery over a course's concepts at the end of each of the last weeks. */
export function weeklyAverages(
  measurements: Measurement[],
  conceptIds: string[],
  now: Date,
  weeks = PROGRESS_WEEKS
): WeekPoint[] {
  const byConcept = new Map(
    conceptIds.map((id) => [id, measurements.filter((m) => m.conceptId === id)])
  );
  return weekEnds(now, weeks).map((end, index) => {
    const values = conceptIds.flatMap((id) => {
      const value = valueAt(byConcept.get(id) ?? [], end);
      return value === null ? [] : [value];
    });
    const mean = average(values);
    return {
      label: `Week ${index + 1}`,
      // First of the seven days the week covers (the week ends on `end`).
      start: new Date(end.getTime() - WEEK_MS + 86_400_000),
      end,
      average: mean === null ? null : Math.round(mean),
      rated: values.length,
    };
  });
}

export type Trend = {
  /** Mastery at the start of the period (the earliest measurement). */
  first: number | null;
  latest: number | null;
  /** Points gained or lost between the two. */
  change: number | null;
  /** FR-029: was rated Weak earlier and is Okay or Strong now. */
  improvedFromWeak: boolean;
  /** Short note for the list: "gap closed", "improved from Weak", or null. */
  note: string | null;
};

/** How a concept developed, from its measurements in the order they were taken. */
export function conceptTrend(values: number[]): Trend {
  if (values.length === 0) {
    return { first: null, latest: null, change: null, improvedFromWeak: false, note: null };
  }
  const first = values[0];
  const latest = values[values.length - 1];
  const now: Rating = ratingFor(latest);
  const improvedFromWeak =
    now !== "WEAK" && values.slice(0, -1).some((value) => ratingFor(value) === "WEAK");
  return {
    first,
    latest,
    change: latest - first,
    improvedFromWeak,
    note: improvedFromWeak ? (now === "STRONG" ? "gap closed" : "improved from Weak") : null,
  };
}

export type CheckComparison = {
  previous: number | null;
  latest: number;
  /** "UP" / "DOWN" when the rating changed, "SAME" otherwise, null with a single check. */
  direction: "UP" | "DOWN" | "SAME" | null;
};

const RANK: Record<Rating, number> = { WEAK: 0, OKAY: 1, STRONG: 2 };

/** FR-031: compares the two most recent understanding-check scores of a concept. */
export function compareChecks(scores: number[]): CheckComparison | null {
  if (scores.length === 0) return null;
  const latest = scores[scores.length - 1];
  if (scores.length === 1) return { previous: null, latest, direction: null };
  const previous = scores[scores.length - 2];
  const delta = RANK[ratingFor(latest)] - RANK[ratingFor(previous)];
  return { previous, latest, direction: delta > 0 ? "UP" : delta < 0 ? "DOWN" : "SAME" };
}
