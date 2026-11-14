import { canShowAggregate } from "@/lib/privacy";

// FR-039: alert the instructor when the share of a section rated Weak on a
// concept is above the section's threshold (default 40%).

export const DEFAULT_WEAK_THRESHOLD = 40;
export const MIN_THRESHOLD = 5;
export const MAX_THRESHOLD = 95;

export type ConceptWeakCount = { conceptId: string; conceptName: string; weak: number };

export type WeakAlert = ConceptWeakCount & { groupSize: number; percent: number };

/**
 * Concepts whose Weak share is above the threshold, worst first. Sections
 * under the privacy minimum never raise alerts, because the alert itself
 * is a class-wide statistic (NFR-11).
 */
export function weakAlerts(
  groupSize: number,
  threshold: number,
  concepts: ConceptWeakCount[]
): WeakAlert[] {
  if (!canShowAggregate(groupSize)) return [];
  return concepts
    .map((c) => ({ ...c, groupSize, percent: Math.round((c.weak / groupSize) * 100) }))
    .filter((c) => (c.weak / groupSize) * 100 > threshold)
    .sort((a, b) => b.percent - a.percent);
}

/** Keeps a threshold typed by the instructor inside the allowed range. */
export function normalizeThreshold(input: unknown): number | null {
  const value = Number(input);
  if (!Number.isInteger(value) || value < MIN_THRESHOLD || value > MAX_THRESHOLD) return null;
  return value;
}
