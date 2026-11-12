// Rules for the grading-criteria chat and the approved rubric (WF-14:
// FR-045, FR-046, FR-047). Pure functions; the database work is in
// src/server/criteria.ts.

export const MAX_CRITERIA_MESSAGE = 2000;
export const MAX_CRITERIA_MESSAGES = 80;
export const MAX_CRITERIA = 8;
export const MAX_CRITERION_NAME = 60;
export const MAX_CRITERION_DESCRIPTION = 300;

/** What stops a chat message from being saved. Null when it is fine. */
export function messageProblem(text: string): string | null {
  const message = text.trim();
  if (message === "") return "Write your answer first.";
  if (message.length > MAX_CRITERIA_MESSAGE) {
    return `Keep the message under ${MAX_CRITERIA_MESSAGE} characters.`;
  }
  return null;
}

/** One rubric row as it comes from the form. */
export type CriterionInput = { name: string; description: string; weight: string };

export type Criterion = { name: string; description: string; weight: number };

/**
 * The rubric to approve (FR-046), or the first problem found. Rows without a
 * name are dropped; the weights are whole percentages that add up to 100.
 */
export function cleanRubric(
  rows: CriterionInput[]
): { ok: true; criteria: Criterion[] } | { ok: false; error: string } {
  const criteria: Criterion[] = [];
  const seen = new Set<string>();
  for (const row of rows) {
    const name = row.name.trim();
    if (name === "") continue;
    if (name.length < 2 || name.length > MAX_CRITERION_NAME) {
      return {
        ok: false,
        error: `Name each criterion in 2 to ${MAX_CRITERION_NAME} characters (“${name.slice(0, 20)}”).`,
      };
    }
    if (seen.has(name.toLowerCase())) {
      return { ok: false, error: `“${name}” is in the rubric twice.` };
    }
    seen.add(name.toLowerCase());
    const description = row.description.trim();
    if (description.length > MAX_CRITERION_DESCRIPTION) {
      return {
        ok: false,
        error: `Keep the description of “${name}” under ${MAX_CRITERION_DESCRIPTION} characters.`,
      };
    }
    const weightText = row.weight.trim().replace(/%$/, "").trim();
    const weight = /^\d{1,3}$/.test(weightText) ? Number(weightText) : Number.NaN;
    if (!(weight >= 1 && weight <= 100)) {
      return { ok: false, error: `Give “${name}” a weight from 1 to 100 percent.` };
    }
    criteria.push({ name, description, weight });
  }
  if (criteria.length === 0) return { ok: false, error: "Add at least one criterion." };
  if (criteria.length > MAX_CRITERIA) {
    return { ok: false, error: `A rubric can have at most ${MAX_CRITERIA} criteria.` };
  }
  const total = criteria.reduce((sum, c) => sum + c.weight, 0);
  if (total !== 100) {
    return { ok: false, error: `The weights add up to ${total}%. They must add up to 100%.` };
  }
  return { ok: true, criteria };
}

export type RubricState = "NONE" | "APPROVED" | "OUTDATED";

/**
 * Where the rubric stands: not approved yet, approved, or approved before the
 * instructor's latest answer in the conversation (worth another look).
 */
export function rubricState(
  approvedAt: Date | null,
  lastInstructorMessageAt: Date | null
): RubricState {
  if (!approvedAt) return "NONE";
  if (lastInstructorMessageAt && lastInstructorMessageAt.getTime() > approvedAt.getTime()) {
    return "OUTDATED";
  }
  return "APPROVED";
}
