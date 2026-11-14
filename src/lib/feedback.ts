// Rules for student-specific feedback (WF-19: FR-063, FR-064). Pure functions;
// the database work is in src/server/feedback.ts. A feedback item goes through
// the same stages as a correction (draft → approved → released, see
// src/lib/grading.ts) and is released together with the grades (FR-055).

export const MAX_FEEDBACK = 1000;

/** What the instructor typed, or why it cannot be saved. */
export function cleanFeedback(text: string): { ok: true; text: string } | { ok: false; error: string } {
  const cleaned = text.trim();
  if (cleaned === "") {
    return { ok: false, error: "Write the feedback the student should read." };
  }
  if (cleaned.length > MAX_FEEDBACK) {
    return { ok: false, error: `Keep the feedback under ${MAX_FEEDBACK} characters.` };
  }
  return { ok: true, text: cleaned };
}

export type FeedbackGroup = { category: string; total: number; drafts: number };

/**
 * The review queue grouped by kind of issue: the groups with the most drafts
 * first, then by name.
 */
export function groupFeedback(items: { category: string; draft: boolean }[]): FeedbackGroup[] {
  const groups = new Map<string, FeedbackGroup>();
  for (const item of items) {
    const group = groups.get(item.category) ?? { category: item.category, total: 0, drafts: 0 };
    group.total += 1;
    if (item.draft) group.drafts += 1;
    groups.set(item.category, group);
  }
  return [...groups.values()].sort(
    (a, b) => b.drafts - a.drafts || b.total - a.total || a.category.localeCompare(b.category)
  );
}
