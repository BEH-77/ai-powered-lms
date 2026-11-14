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

/** The most mastery one answer can show, by the difficulty of its question (1–3). */
export const EVIDENCE_CAP = [70, 85, 100] as const;

/** How much one practice answer counts against what was known before. */
export const PRACTICE_WEIGHT = 0.25;

/**
 * FR-028: mastery after one evaluated practice answer. The answer's score
 * counts for a quarter, scaled by the question's difficulty (an easy
 * question cannot prove full mastery). A correct answer never lowers the
 * value and an incorrect one never raises it.
 */
export function masteryAfterPractice(
  previous: number | null,
  answer: { isCorrect: boolean; score: number; difficulty: number }
): number {
  const cap = EVIDENCE_CAP[Math.max(1, Math.min(3, answer.difficulty)) - 1];
  const evidence = (answer.score * cap) / 100;
  if (previous === null) return clampMastery(evidence);
  const blended = previous * (1 - PRACTICE_WEIGHT) + evidence * PRACTICE_WEIGHT;
  return clampMastery(answer.isCorrect ? Math.max(previous, blended) : Math.min(previous, blended));
}
