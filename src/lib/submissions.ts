// Rules for student submissions (WF-18: FR-048, FR-062). Pure functions; the
// database work is in src/server/submissions.ts.

/** NFR-05 sizes the grading for answers of at most 2,000 words. */
export const MAX_ANSWER_WORDS = 2000;

export function wordCount(text: string): number {
  const trimmed = text.trim();
  return trimmed === "" ? 0 : trimmed.split(/\s+/).length;
}

/** Where an assignment stands for one student. Never stored. */
export type StudentAssignmentState =
  | "ACTIVE" // open, nothing submitted yet (maybe a saved draft)
  | "SUBMITTED" // open and submitted; can still be changed
  | "CLOSED" // deadline passed, work was submitted
  | "GRADED" // the instructor released the grade (FR-055)
  | "MISSED"; // deadline passed without a submission

export const STUDENT_STATE_LABEL: Record<StudentAssignmentState, string> = {
  ACTIVE: "Active",
  SUBMITTED: "Submitted",
  CLOSED: "Closed",
  GRADED: "Graded",
  MISSED: "Not submitted",
};

export function studentAssignmentState(
  assignment: { dueAt: Date },
  submittedAt: Date | null,
  now: Date,
  /** True once the instructor released this student's grade. */
  graded = false
): StudentAssignmentState {
  const open = now.getTime() < assignment.dueAt.getTime();
  if (open) return submittedAt ? "SUBMITTED" : "ACTIVE";
  if (!submittedAt) return "MISSED";
  return graded ? "GRADED" : "CLOSED";
}

/** FR-048: answers are accepted strictly before the deadline. */
export function isOpen(dueAt: Date | null, now: Date): boolean {
  return dueAt !== null && now.getTime() < dueAt.getTime();
}

export type AnswerInput = { questionId: string; text: string };

/**
 * What stops the answers from being saved or submitted. Saving a draft only
 * checks the length; submitting needs at least one answer.
 */
export function answersProblem(
  answers: AnswerInput[],
  questionIds: string[],
  submit: boolean
): string | null {
  const known = new Set(questionIds);
  if (answers.some((answer) => !known.has(answer.questionId))) {
    return "That question is not part of this assignment.";
  }
  for (const [index, questionId] of questionIds.entries()) {
    const text = answers.find((answer) => answer.questionId === questionId)?.text ?? "";
    const words = wordCount(text);
    if (words > MAX_ANSWER_WORDS) {
      return `Your answer to question ${index + 1} has ${words} words. The limit is ${MAX_ANSWER_WORDS}.`;
    }
  }
  if (submit && answers.every((answer) => answer.text.trim() === "")) {
    return "Write your answer before you submit.";
  }
  return null;
}
