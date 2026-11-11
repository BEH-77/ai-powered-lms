import { clampMastery } from "@/lib/rating";

// How a student's 0–100 concept mastery changes (FR-028). Pure functions,
// so the rules are easy to test and to explain.

/**
 * After an understanding check: the new evidence (the rated explanation)
 * counts a little more than what was known before.
 */
export function masteryAfterCheck(previous: number | null, score: number): number {
  if (previous === null) return clampMastery(score);
  return clampMastery(previous * 0.4 + score * 0.6);
}
