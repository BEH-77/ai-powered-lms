// Strong / Okay / Weak ratings. A rating is always derived from a 0–100
// value (mastery, or the share of points earned) and is never stored.

export type Rating = "STRONG" | "OKAY" | "WEAK";

export const STRONG_MIN = 80;
export const OKAY_MIN = 60;

export function ratingFor(value: number): Rating {
  if (value >= STRONG_MIN) return "STRONG";
  if (value >= OKAY_MIN) return "OKAY";
  return "WEAK";
}

export const RATING_LABEL: Record<Rating, string> = {
  STRONG: "Strong",
  OKAY: "Okay",
  WEAK: "Weak",
};

export type RatingCounts = { weak: number; okay: number; strong: number; unrated: number };

/** Counts ratings for a list of values; null means "not rated yet". */
export function countRatings(values: (number | null | undefined)[]): RatingCounts {
  const counts: RatingCounts = { weak: 0, okay: 0, strong: 0, unrated: 0 };
  for (const value of values) {
    if (value == null) counts.unrated += 1;
    else if (ratingFor(value) === "WEAK") counts.weak += 1;
    else if (ratingFor(value) === "OKAY") counts.okay += 1;
    else counts.strong += 1;
  }
  return counts;
}

export function clampMastery(value: number): number {
  return Math.max(0, Math.min(100, Math.round(value)));
}

export function average(values: number[]): number | null {
  if (values.length === 0) return null;
  return values.reduce((sum, v) => sum + v, 0) / values.length;
}
