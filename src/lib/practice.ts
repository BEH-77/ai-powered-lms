import type { AiService } from "@/lib/ai/types";
import { wordCount } from "@/lib/ai/text";
import { MAX_DIFFICULTY, MIN_DIFFICULTY, type QuestionKind } from "@/lib/questions";
import { OKAY_MIN, ratingFor } from "@/lib/rating";

// Rules of a practice session (WF-06). Pure functions: the server code and
// the seed both go through them, and they are easy to test.

/** Questions in one practice session (fewer when the concept has fewer approved ones). */
export const PRACTICE_LENGTH = 8;

/** A question is left behind after this many answers, right or wrong. */
export const MAX_TRIES = 2;

/** Longest written answer, in words, per question format. */
export const ANSWER_WORD_LIMIT: Record<Exclude<QuestionKind, "MCQ">, number> = {
  SHORT: 80,
  EXPLANATION: 300,
  CODE: 300,
};

/** FR-027: the difficulty goes up after this many correct answers in a row … */
export const UP_AFTER = 3;
/** … and down after this many incorrect answers in a row. */
export const DOWN_AFTER = 2;

/**
 * Where a session starts: a student who is Weak on the concept (or not rated
 * yet) starts at level 1, Okay at level 2, Strong at level 3.
 */
export function startLevelFor(mastery: number | null): number {
  if (mastery === null) return MIN_DIFFICULTY;
  const rating = ratingFor(mastery);
  return rating === "STRONG" ? MAX_DIFFICULTY : rating === "OKAY" ? 2 : MIN_DIFFICULTY;
}

/**
 * FR-027: the difficulty level after a run of answers, given in the order
 * they were submitted. Every evaluated answer counts, second tries included.
 * A streak starts again once it has moved the level.
 */
export function levelAfter(startLevel: number, answers: { isCorrect: boolean }[]): number {
  let level = startLevel;
  let correct = 0;
  let incorrect = 0;
  for (const answer of answers) {
    if (answer.isCorrect) {
      correct += 1;
      incorrect = 0;
      if (correct === UP_AFTER) {
        level = Math.min(MAX_DIFFICULTY, level + 1);
        correct = 0;
      }
    } else {
      incorrect += 1;
      correct = 0;
      if (incorrect === DOWN_AFTER) {
        level = Math.max(MIN_DIFFICULTY, level - 1);
        incorrect = 0;
      }
    }
  }
  return level;
}

export type PoolQuestion = { id: string; difficulty: number };
export type AttemptMark = { questionId: string; isCorrect: boolean };

/** How often a question was answered in this session. */
export function triesOn(questionId: string, attempts: AttemptMark[]): number {
  return attempts.filter((a) => a.questionId === questionId).length;
}

/** Finished with a question: answered correctly, or tried MAX_TRIES times. */
export function isDone(questionId: string, attempts: AttemptMark[]): boolean {
  const own = attempts.filter((a) => a.questionId === questionId);
  return own.some((a) => a.isCorrect) || own.length >= MAX_TRIES;
}

export type PracticePlan = {
  /** Questions this session will ask in total. */
  total: number;
  /** Questions finished so far. */
  done: number;
  /** The question to show now, or null when the session is complete. */
  currentId: string | null;
  /** The difficulty level the session is at now (FR-027). */
  level: number;
};

/**
 * Where a session stands, from its attempts alone (nothing else is stored).
 * `attempts` are in the order they were submitted. A question that was
 * answered wrongly once stays current for its second try; otherwise the next
 * question is an unanswered one at the current level, or as close to it as
 * the pool allows (the easier one when two are equally close).
 */
export function planPractice(
  pool: PoolQuestion[],
  attempts: AttemptMark[],
  startLevel: number = MIN_DIFFICULTY
): PracticePlan {
  const level = levelAfter(startLevel, attempts);
  const asked = [...new Set(attempts.map((a) => a.questionId))];
  const open = asked.find((id) => !isDone(id, attempts)) ?? null;
  const done = asked.length - (open ? 1 : 0);
  const fresh = pool
    .filter((q) => !asked.includes(q.id))
    .sort(
      (a, b) =>
        Math.abs(a.difficulty - level) - Math.abs(b.difficulty - level) ||
        a.difficulty - b.difficulty ||
        a.id.localeCompare(b.id)
    );
  const total = Math.min(PRACTICE_LENGTH, asked.length + fresh.length);
  if (open) return { total, done, currentId: open, level };
  if (done >= total) return { total, done, currentId: null, level };
  return { total, done, currentId: fresh[0].id, level };
}

export type EvaluatedAnswer = {
  isCorrect: boolean;
  /** 0–100. */
  score: number;
  /** What the student reads next; after a wrong answer it ends with a guiding question (FR-023). */
  feedback: string;
};

export type QuestionToEvaluate = {
  type: QuestionKind;
  modelAnswer: string;
  conceptName: string;
  sourceLabel: string | null;
};

/**
 * Evaluates one practice answer. For multiple choice pass the chosen option;
 * for the written formats pass the text.
 */
export async function evaluateAnswer(
  ai: AiService,
  question: QuestionToEvaluate,
  given: { text: string; chosenOption?: { text: string; isCorrect: boolean } }
): Promise<EvaluatedAnswer> {
  let isCorrect: boolean;
  let score: number;
  let verdict: string;
  if (question.type === "MCQ") {
    isCorrect = given.chosenOption?.isCorrect === true;
    score = isCorrect ? 100 : 0;
    verdict = isCorrect ? "Correct." : "Not quite.";
  } else {
    const rating = await ai.rateAnswer({
      type: question.type,
      modelAnswer: question.modelAnswer,
      answer: given.text,
      sourceLabel: question.sourceLabel,
    });
    score = rating.score;
    isCorrect = score >= OKAY_MIN;
    verdict = rating.feedback;
  }
  if (isCorrect) return { isCorrect, score, feedback: verdict };
  const guiding = await ai.followUp({
    type: question.type,
    conceptName: question.conceptName,
    modelAnswer: question.modelAnswer,
    answer: question.type === "MCQ" ? (given.chosenOption?.text ?? "") : given.text,
    sourceLabel: question.sourceLabel,
  });
  return { isCorrect, score, feedback: `${verdict} ${guiding}` };
}

/** Returns an error message for a written answer, or null when it can be evaluated. */
export function checkWrittenAnswer(type: Exclude<QuestionKind, "MCQ">, text: string): string | null {
  const length = wordCount(text);
  if (length === 0) return "Write your answer before submitting.";
  const limit = ANSWER_WORD_LIMIT[type];
  if (length > limit) return `Keep your answer within ${limit} words (now ${length}).`;
  return null;
}
