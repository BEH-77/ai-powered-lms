// Rules for assignments (WF-13: FR-043, FR-044). Pure functions; the
// database work is in src/server/assignments.ts.

export const QUESTION_TYPES = ["WRITTEN", "SHORT", "CODE"] as const;
export type QuestionType = (typeof QUESTION_TYPES)[number];

export const QUESTION_TYPE_LABEL: Record<QuestionType, string> = {
  WRITTEN: "Written response / essay",
  SHORT: "Short answer",
  CODE: "Code",
};

export const MAX_TITLE = 80;
export const MAX_INSTRUCTIONS = 4000;
export const MAX_PROMPT = 2000;
export const MAX_QUESTIONS = 20;
export const MAX_POINTS = 1000;
export const DEFAULT_POINTS = 10;
export const MAX_HINTS = 5;
export const MAX_HINT = 300;

export function isQuestionType(value: string): value is QuestionType {
  return (QUESTION_TYPES as readonly string[]).includes(value);
}

/** Points typed in a form: "10", "2.5" or "2,5". NaN when it is not a number. */
export function parsePoints(value: string): number {
  const text = value.trim().replace(",", ".");
  return /^\d+(\.\d+)?$/.test(text) ? Number(text) : Number.NaN;
}

/** One question as it comes from the form. `id` is null for a new question. */
export type QuestionInput = {
  id: string | null;
  type: string;
  prompt: string;
  points: string;
  /** Guiding hints, one per line (FR-022). */
  hints?: string;
  /** The concept the question tests, for the class statistics (FR-056); empty for none. */
  conceptId?: string;
  remove?: boolean;
};

export type CleanQuestion = {
  id: string | null;
  type: QuestionType;
  prompt: string;
  maxPoints: number;
  hints: string[];
  conceptId: string | null;
};

/** The hints an instructor typed, one per line; empty lines and list marks are dropped. */
export function parseHints(text: string): string[] {
  return text
    .split(/\r?\n/)
    .map((line) => line.replace(/^\s*(?:[-•*]|\d+[.)])\s+/, "").trim())
    .filter((line) => line !== "");
}

/**
 * The questions to keep, in order, or the first problem found. Questions
 * ticked "remove" and new questions left empty are dropped.
 */
export function cleanQuestions(
  inputs: QuestionInput[]
): { ok: true; questions: CleanQuestion[] } | { ok: false; error: string } {
  const questions: CleanQuestion[] = [];
  for (const input of inputs) {
    const prompt = input.prompt.trim();
    if (input.remove) continue;
    if (input.id === null && prompt === "") continue;
    const number = questions.length + 1;
    if (prompt === "") {
      return { ok: false, error: `Question ${number} has no text. Write it or tick “Remove”.` };
    }
    if (prompt.length > MAX_PROMPT) {
      return { ok: false, error: `Keep question ${number} under ${MAX_PROMPT} characters.` };
    }
    if (!isQuestionType(input.type)) {
      return { ok: false, error: `Choose a question type for question ${number}.` };
    }
    const maxPoints = input.points.trim() === "" ? DEFAULT_POINTS : parsePoints(input.points);
    if (!(maxPoints > 0) || maxPoints > MAX_POINTS) {
      return {
        ok: false,
        error: `Question ${number} needs points between 0 and ${MAX_POINTS}, for example 10.`,
      };
    }
    const hints = parseHints(input.hints ?? "");
    if (hints.length > MAX_HINTS) {
      return { ok: false, error: `Question ${number} can have at most ${MAX_HINTS} hints.` };
    }
    if (hints.some((hint) => hint.length > MAX_HINT)) {
      return { ok: false, error: `Keep each hint of question ${number} under ${MAX_HINT} characters.` };
    }
    questions.push({
      id: input.id,
      type: input.type,
      prompt,
      maxPoints,
      hints,
      conceptId: (input.conceptId ?? "").trim() || null,
    });
  }
  if (questions.length > MAX_QUESTIONS) {
    return { ok: false, error: `An assignment can have at most ${MAX_QUESTIONS} questions.` };
  }
  return { ok: true, questions };
}

/** What stops a draft from being saved (FR-043). Null when it can be saved. */
export function draftProblem(input: { title: string; instructions: string }): string | null {
  const title = input.title.trim();
  if (title.length < 2 || title.length > MAX_TITLE) {
    return `Enter a title of 2 to ${MAX_TITLE} characters, for example Response Paper 2.`;
  }
  if (input.instructions.trim().length > MAX_INSTRUCTIONS) {
    return `Keep the instructions under ${MAX_INSTRUCTIONS} characters.`;
  }
  return null;
}

/**
 * What is still missing before an assignment can be published (FR-043): a
 * deadline in the future and at least one question. Empty when it is ready.
 */
export function publishProblems(
  assignment: { dueAt: Date | null; questionCount: number },
  now: Date
): string[] {
  const problems: string[] = [];
  if (!assignment.dueAt) problems.push("Set a submission deadline.");
  else if (assignment.dueAt.getTime() <= now.getTime()) {
    problems.push("The submission deadline must be in the future.");
  }
  if (assignment.questionCount === 0) problems.push("Add at least one question.");
  return problems;
}

export type AssignmentState = "DRAFT" | "OPEN" | "CLOSED";

export const ASSIGNMENT_STATE_LABEL: Record<AssignmentState, string> = {
  DRAFT: "Draft",
  OPEN: "Open",
  CLOSED: "Closed",
};

/** Draft, open for submissions, or closed (the deadline has passed). Never stored. */
export function assignmentState(
  assignment: { status: "DRAFT" | "PUBLISHED"; dueAt: Date | null },
  now: Date
): AssignmentState {
  if (assignment.status === "DRAFT") return "DRAFT";
  return assignment.dueAt && assignment.dueAt.getTime() <= now.getTime() ? "CLOSED" : "OPEN";
}

export function totalPoints(questions: { maxPoints: number }[]): number {
  return Math.round(questions.reduce((sum, q) => sum + q.maxPoints, 0) * 100) / 100;
}

/**
 * FR-044: the chosen concepts that none of the chosen resources covers, so
 * the instructor can add a resource (or knows students have no source for it).
 */
export function uncoveredConcepts<T extends { id: string }>(
  concepts: T[],
  materialIds: string[],
  sources: { conceptId: string; materialId: string }[]
): T[] {
  const chosen = new Set(materialIds);
  const covered = new Set(sources.filter((s) => chosen.has(s.materialId)).map((s) => s.conceptId));
  return concepts.filter((concept) => !covered.has(concept.id));
}
