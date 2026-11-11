// Practice question formats (FR-012) and the checks applied when an
// instructor edits a question before approving it (FR-015).

export type QuestionKind = "MCQ" | "SHORT" | "EXPLANATION" | "CODE";

export const QUESTION_TYPE_LABEL: Record<QuestionKind, string> = {
  MCQ: "multiple choice",
  SHORT: "short answer",
  EXPLANATION: "explanation",
  CODE: "code writing",
};

export const DIFFICULTY_LEVELS = [1, 2, 3] as const;
export const MIN_DIFFICULTY = 1;
export const MAX_DIFFICULTY = 3;

export type QuestionEdit = {
  prompt: string;
  difficulty: number;
  modelAnswer: string;
  explanation: string;
  /** MCQ only. */
  options: { text: string; isCorrect: boolean }[];
  hints: string[];
};

/** Returns an error message, or null when the edited question is acceptable. */
export function validateQuestionEdit(type: QuestionKind, edit: QuestionEdit): string | null {
  if (edit.prompt.trim().length < 5) return "Write the question (at least 5 characters).";
  if (edit.prompt.length > 1000) return "The question is longer than 1,000 characters.";
  if (!DIFFICULTY_LEVELS.includes(edit.difficulty as 1 | 2 | 3)) {
    return "Choose a difficulty from 1 to 3.";
  }
  if (type === "MCQ") {
    if (edit.options.length < 2) return "A multiple-choice question needs at least two options.";
    if (edit.options.some((o) => o.text.trim() === "")) return "Every option needs some text.";
    if (edit.options.filter((o) => o.isCorrect).length !== 1) {
      return "Mark exactly one option as correct.";
    }
  } else if (edit.modelAnswer.trim().length < 3) {
    return "Describe what a correct answer must contain.";
  }
  if (edit.hints.some((hint) => hint.length > 400)) return "A hint is longer than 400 characters.";
  return null;
}

/** "A", "B", "C" … for option positions 0, 1, 2 … */
export function optionLetter(index: number): string {
  return String.fromCharCode(65 + index);
}
