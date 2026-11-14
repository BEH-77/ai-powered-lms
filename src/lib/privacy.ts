// Privacy rule for class-wide statistics (NFR-11, FR-021): aggregate
// percentages are hidden for groups of fewer than five students. Every
// screen that shows a class-level number must go through these helpers.

export const MIN_GROUP_SIZE = 5;

export function canShowAggregate(groupSize: number): boolean {
  return groupSize >= MIN_GROUP_SIZE;
}

/**
 * Share of `part` in `total` as a whole percentage, or null when the group
 * is too small to show (or empty).
 */
export function aggregatePercent(part: number, total: number): number | null {
  if (!canShowAggregate(total)) return null;
  return Math.round((part / total) * 100);
}

export const SMALL_GROUP_MESSAGE = `Hidden to protect privacy: fewer than ${MIN_GROUP_SIZE} students.`;
