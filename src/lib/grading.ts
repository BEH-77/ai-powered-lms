// Rules for reviewing draft corrections (WF-15: FR-049 – FR-053). Pure
// functions; the database work is in src/server/grading.ts.

export const MAX_GRADE_COMMENT = 1500;

export type GradeStatus = "DRAFT" | "APPROVED";

export const GRADE_STATUS_LABEL: Record<GradeStatus, string> = {
  DRAFT: "Draft",
  APPROVED: "Approved",
};

// ─── Stages of a correction (FR-054, FR-055 · NFR-17) ───────────────────────

/**
 * Where a correction stands. NONE: nothing drafted yet. A released grade is an
 * approved grade with a release time; it is the only stage a student can see.
 */
export type GradeStage = "NONE" | "DRAFT" | "APPROVED" | "RELEASED";

export const GRADE_STAGE_LABEL: Record<Exclude<GradeStage, "NONE">, string> = {
  DRAFT: "Draft",
  APPROVED: "Approved",
  RELEASED: "Released",
};

export function gradeStage(
  grade: { status: GradeStatus; releasedAt: Date | null } | null | undefined
): GradeStage {
  if (!grade) return "NONE";
  if (grade.status === "DRAFT") return "DRAFT";
  return grade.releasedAt ? "RELEASED" : "APPROVED";
}

/** What can happen to a correction. DRAFT is done by the AI, everything else by an instructor. */
export type GradeAction = "DRAFT" | "REVISE" | "APPROVE" | "REOPEN" | "RELEASE";

const TRANSITIONS: Record<GradeStage, Partial<Record<GradeAction, GradeStage>>> = {
  NONE: { DRAFT: "DRAFT" },
  // Drafting again replaces an unapproved draft (after a rubric change).
  DRAFT: { DRAFT: "DRAFT", REVISE: "DRAFT", APPROVE: "APPROVED" },
  APPROVED: { REOPEN: "DRAFT", RELEASE: "RELEASED" },
  // A released grade has been seen by the student: it is final in v1.
  RELEASED: {},
};

/**
 * The stage after an action, or null when the action is not allowed there.
 * NFR-17: RELEASED can only be reached from APPROVED, and APPROVED only by an
 * instructor's APPROVE — the AI's DRAFT never leads further than DRAFT.
 */
export function nextStage(stage: GradeStage, action: GradeAction): GradeStage | null {
  return TRANSITIONS[stage][action] ?? null;
}

/** FR-054: the only corrections a student may be shown. */
export function visibleToStudent(
  grade: { status: GradeStatus; releasedAt: Date | null } | null | undefined
): boolean {
  return gradeStage(grade) === "RELEASED";
}

/** FR-049: drafts are made after the deadline, from an approved rubric. */
export function draftingProblem(
  assignment: { status: "DRAFT" | "PUBLISHED"; dueAt: Date | null; rubricApprovedAt: Date | null },
  now: Date
): string | null {
  if (assignment.status !== "PUBLISHED" || !assignment.dueAt) {
    return "This assignment is not published.";
  }
  if (now.getTime() < assignment.dueAt.getTime()) {
    return "Draft corrections are made after the submission deadline.";
  }
  if (!assignment.rubricApprovedAt) {
    return "Approve the grading rubric first: drafts are made from the approved criteria.";
  }
  return null;
}

/** Points typed by the instructor: "4", "3.5" or "3,5". NaN when it is not a number. */
export function parseScore(value: string): number {
  const text = value.trim().replace(",", ".");
  return /^\d+(\.\d{1,2})?$/.test(text) ? Number(text) : Number.NaN;
}

/** One revised correction as it comes from the form. */
export type CorrectionInput = { questionId: string; points: string; comment: string };

export type CleanCorrection = { questionId: string; points: number; comment: string };

/**
 * FR-052: the instructor's revised points and comments, or the first problem.
 * Every question of the assignment must be there, within its maximum.
 */
export function cleanCorrections(
  inputs: CorrectionInput[],
  questions: { id: string; maxPoints: number }[]
): { ok: true; corrections: CleanCorrection[] } | { ok: false; error: string } {
  const corrections: CleanCorrection[] = [];
  for (const [index, question] of questions.entries()) {
    const input = inputs.find((row) => row.questionId === question.id);
    if (!input) return { ok: false, error: `Question ${index + 1} is missing from the correction.` };
    const points = parseScore(input.points);
    if (Number.isNaN(points) || points > question.maxPoints) {
      return {
        ok: false,
        error: `Give question ${index + 1} a score from 0 to ${question.maxPoints}.`,
      };
    }
    const comment = input.comment.trim();
    if (comment.length > MAX_GRADE_COMMENT) {
      return {
        ok: false,
        error: `Keep the comment on question ${index + 1} under ${MAX_GRADE_COMMENT} characters.`,
      };
    }
    corrections.push({ questionId: question.id, points, comment });
  }
  if (inputs.some((row) => !questions.some((q) => q.id === row.questionId))) {
    return { ok: false, error: "That question is not part of this assignment." };
  }
  return { ok: true, corrections };
}

export function sumPoints(values: (number | null | undefined)[]): number {
  return Math.round(values.reduce<number>((sum, value) => sum + (value ?? 0), 0) * 100) / 100;
}

/**
 * Where the excerpt sits in the answer, so the page can highlight it. Null
 * when the answer no longer contains it.
 */
export function splitAtExcerpt(
  answer: string,
  excerpt: string
): { before: string; marked: string; after: string } | null {
  if (excerpt === "") return null;
  const start = answer.indexOf(excerpt);
  if (start < 0) return null;
  return {
    before: answer.slice(0, start),
    marked: excerpt,
    after: answer.slice(start + excerpt.length),
  };
}
