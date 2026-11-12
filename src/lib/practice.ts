import type { AiService } from "@/lib/ai/types";
import { wordCount } from "@/lib/ai/text";
import type { QuestionKind } from "@/lib/questions";
import { OKAY_MIN } from "@/lib/rating";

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
};

/**
 * Where a session stands, from its attempts alone (nothing else is stored).
 * A question that was answered wrongly once stays current for its second
 * try; otherwise the next unanswered question of the pool is asked, easiest
 * first.
 */
export function planPractice(pool: PoolQuestion[], attempts: AttemptMark[]): PracticePlan {
  const asked = [...new Set(attempts.map((a) => a.questionId))];
  const open = asked.find((id) => !isDone(id, attempts)) ?? null;
  const done = asked.length - (open ? 1 : 0);
  const fresh = [...pool]
    .sort((a, b) => a.difficulty - b.difficulty || a.id.localeCompare(b.id))
    .filter((q) => !asked.includes(q.id));
  const total = Math.min(PRACTICE_LENGTH, asked.length + fresh.length);
  if (open) return { total, done, currentId: open };
  if (done >= total) return { total, done, currentId: null };
  return { total, done, currentId: fresh[0].id };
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
