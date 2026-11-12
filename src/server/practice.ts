import { getAi } from "@/lib/ai";
import { MAX_HELP_MESSAGE } from "@/lib/ai/guidance";
import type { Guidance } from "@/lib/ai/types";
import { db } from "@/lib/db";
import { citation } from "@/lib/materials";
import { masteryAfterPractice } from "@/lib/mastery-rules";
import {
  checkWrittenAnswer,
  evaluateAnswer,
  isDone,
  levelAfter,
  planPractice,
  startLevelFor,
  type AttemptMark,
} from "@/lib/practice";
import type { QuestionKind } from "@/lib/questions";
import { enrolledSections } from "@/server/access";
import { currentMastery } from "@/server/mastery";

// Practice on one concept (WF-06): approved questions in all four formats
// (FR-012) with their source (FR-014, FR-025), instructor-approved hints on
// request (FR-022), a guiding question after a wrong answer (FR-023) and
// "Ask Schola", which guides but never hands out the answer (FR-024).
// The difficulty adapts to the student's answers (FR-027) and every
// evaluated answer records a new mastery value for the concept (FR-028).
// A session belongs to one student; every function filters by that id (NFR-07).

export type PracticeResult<T = object> = ({ ok: true } & T) | { ok: false; error: string };

type Source = { sourceLabel: string | null; material: { id: string; page: number } | null };

function sourceOf(question: {
  sourcePage: number | null;
  material: { id: string; fileName: string } | null;
}): Source {
  if (!question.material || question.sourcePage === null) return { sourceLabel: null, material: null };
  return {
    sourceLabel: citation({
      fileName: question.material.fileName,
      pageStart: question.sourcePage,
      pageEnd: question.sourcePage,
    }),
    material: { id: question.material.id, page: question.sourcePage },
  };
}

// ─── Starting ───────────────────────────────────────────────────────────────

export type PracticeConcept = {
  id: string;
  name: string;
  emphasized: boolean;
  mastery: number | null;
  /** Approved questions students can practise with. */
  questions: number;
};

export type PracticeSessionSummary = {
  id: string;
  conceptName: string;
  courseTitle: string;
  startedAt: Date;
  finished: boolean;
  answered: number;
  correct: number;
};

/** The student's courses with the concepts they can practise, and their recent sessions. */
export async function practiceOverview(studentId: string) {
  const sections = await enrolledSections(studentId);
  const courseIds = sections.map((s) => s.courseId);
  const [concepts, sessions] = await Promise.all([
    db.concept.findMany({
      where: { courseId: { in: courseIds }, status: "PUBLISHED" },
      orderBy: { createdAt: "asc" },
      select: {
        id: true,
        courseId: true,
        name: true,
        emphasized: true,
        _count: { select: { questions: { where: { status: "APPROVED" } } } },
      },
    }),
    db.practiceSession.findMany({
      where: { studentId, kind: "PRACTICE", courseId: { in: courseIds } },
      orderBy: { startedAt: "desc" },
      take: 8,
      select: {
        id: true,
        startedAt: true,
        endedAt: true,
        course: { select: { title: true } },
        concepts: { select: { concept: { select: { name: true } } } },
        attempts: { select: { questionId: true, isCorrect: true } },
      },
    }),
  ]);
  const mastery = await currentMastery(
    studentId,
    concepts.map((c) => c.id)
  );
  return {
    courses: sections.map((section) => ({
      ...section,
      concepts: concepts
        .filter((c) => c.courseId === section.courseId)
        .map(
          (c): PracticeConcept => ({
            id: c.id,
            name: c.name,
            emphasized: c.emphasized,
            mastery: mastery.get(c.id) ?? null,
            questions: c._count.questions,
          })
        ),
    })),
    sessions: sessions.map((s): PracticeSessionSummary => {
      const asked = [...new Set(s.attempts.map((a) => a.questionId))];
      return {
        id: s.id,
        conceptName: s.concepts[0]?.concept.name ?? "Practice",
        courseTitle: s.course.title,
        startedAt: s.startedAt,
        finished: s.endedAt !== null,
        answered: asked.filter((id) => isDone(id, s.attempts)).length,
        correct: asked.filter((id) => s.attempts.some((a) => a.questionId === id && a.isCorrect))
          .length,
      };
    }),
  };
}

/**
 * Starts practice on one published concept of the course. An unfinished
 * session on the same concept is continued instead of starting a second one.
 */
export async function startPractice(
  studentId: string,
  courseId: string,
  conceptId: string
): Promise<PracticeResult<{ sessionId: string }>> {
  const concept = await db.concept.findFirst({
    where: { id: conceptId, courseId, status: "PUBLISHED" },
    select: {
      id: true,
      name: true,
      _count: { select: { questions: { where: { status: "APPROVED" } } } },
    },
  });
  if (!concept) return { ok: false, error: "Choose a topic of this course." };
  if (concept._count.questions === 0) {
    return { ok: false, error: `"${concept.name}" has no approved practice questions yet.` };
  }
  const open = await db.practiceSession.findFirst({
    where: { studentId, courseId, kind: "PRACTICE", endedAt: null, concepts: { some: { conceptId } } },
    orderBy: { startedAt: "desc" },
    select: { id: true },
  });
  if (open) return { ok: true, sessionId: open.id };
  const session = await db.practiceSession.create({
    data: {
      studentId,
      courseId,
      kind: "PRACTICE",
      concepts: { create: [{ conceptId, position: 0 }] },
    },
    select: { id: true },
  });
  return { ok: true, sessionId: session.id };
}

// ─── Reading a session ──────────────────────────────────────────────────────

export type PracticeQuestion = Source & {
  id: string;
  type: QuestionKind;
  difficulty: number;
  prompt: string;
  /** Multiple choice only. Which option is correct is never sent to the page. */
  options: { id: string; text: string }[];
  /** Answers already given to this question in this session. */
  tries: number;
  /** After a wrong first answer: the feedback with its guiding question (FR-023). */
  lastFeedback: string | null;
  lastAnswer: string | null;
  /** Hints the student has asked for, in order (FR-022). */
  hints: string[];
  hintsLeft: number;
};

export type PracticeHistoryItem = {
  questionId: string;
  prompt: string;
  difficulty: number;
  isCorrect: boolean;
  tries: number;
  hintsUsed: number;
  /** The answer that closed the question; opens its explanation. */
  attemptId: string;
};

export type PracticeView = {
  id: string;
  courseId: string;
  courseTitle: string;
  concept: { id: string; name: string };
  mastery: number | null;
  finished: boolean;
  /** 1-based number of the current question. */
  number: number;
  total: number;
  /** Difficulty level the session is at (1–3, FR-027). */
  level: number;
  question: PracticeQuestion | null;
  history: PracticeHistoryItem[];
};

async function loadSession(studentId: string, sessionId: string) {
  const session = await db.practiceSession.findFirst({
    where: { id: sessionId, studentId, kind: "PRACTICE" },
    select: {
      id: true,
      courseId: true,
      startedAt: true,
      endedAt: true,
      course: { select: { title: true } },
      concepts: {
        orderBy: { position: "asc" },
        take: 1,
        select: { concept: { select: { id: true, name: true } } },
      },
      attempts: {
        orderBy: { createdAt: "asc" },
        select: {
          id: true,
          questionId: true,
          isCorrect: true,
          feedback: true,
          answerText: true,
        },
      },
      hintUses: {
        orderBy: { createdAt: "asc" },
        select: { hintId: true, hint: { select: { questionId: true, text: true } } },
      },
    },
  });
  if (!session || session.concepts.length === 0) return null;
  const concept = session.concepts[0].concept;
  const [pool, atStart] = await Promise.all([
    db.question.findMany({
      where: { conceptId: concept.id, status: "APPROVED" },
      select: { id: true, difficulty: true },
    }),
    // The session's first level follows the mastery the student came in with.
    db.masteryRecord.findFirst({
      where: { studentId, conceptId: concept.id, recordedAt: { lt: session.startedAt } },
      orderBy: { recordedAt: "desc" },
      select: { value: true },
    }),
  ]);
  const startLevel = startLevelFor(atStart?.value ?? null);
  // A question the instructor withdrew after it was asked no longer counts.
  const approved = new Set(pool.map((q) => q.id));
  const marks: AttemptMark[] = session.attempts.filter((a) => approved.has(a.questionId));
  const plan = planPractice(pool, marks, startLevel);
  const finished = session.endedAt !== null || plan.currentId === null;
  return { session, concept, plan, finished, startLevel };
}

/** A practice session of this student, or null (also for other students' sessions). */
export async function getPractice(studentId: string, sessionId: string): Promise<PracticeView | null> {
  const loaded = await loadSession(studentId, sessionId);
  if (!loaded) return null;
  const { session, concept, plan, finished } = loaded;
  const attempts = session.attempts;
  const asked = [...new Set(attempts.map((a) => a.questionId))];
  const currentId = finished ? null : plan.currentId;

  const [questions, mastery] = await Promise.all([
    db.question.findMany({
      where: { id: { in: currentId ? [...asked, currentId] : asked } },
      select: {
        id: true,
        type: true,
        difficulty: true,
        prompt: true,
        sourcePage: true,
        material: { select: { id: true, fileName: true } },
        options: { orderBy: { position: "asc" }, select: { id: true, text: true } },
        hints: {
          where: { status: "APPROVED" },
          orderBy: { position: "asc" },
          select: { id: true },
        },
      },
    }),
    currentMastery(studentId, [concept.id]),
  ]);
  const byId = new Map(questions.map((q) => [q.id, q]));
  const hintsUsedOn = (questionId: string) =>
    session.hintUses.filter((use) => use.hint.questionId === questionId);

  let question: PracticeQuestion | null = null;
  const current = currentId ? byId.get(currentId) : undefined;
  if (current) {
    const own = attempts.filter((a) => a.questionId === current.id);
    const last = own[own.length - 1] ?? null;
    const used = hintsUsedOn(current.id);
    const usedIds = new Set(used.map((use) => use.hintId));
    question = {
      id: current.id,
      type: current.type,
      difficulty: current.difficulty,
      prompt: current.prompt,
      options: current.options,
      ...sourceOf(current),
      tries: own.length,
      lastFeedback: last?.feedback ?? null,
      lastAnswer: last?.answerText ?? null,
      hints: used.map((use) => use.hint.text),
      hintsLeft: current.hints.filter((hint) => !usedIds.has(hint.id)).length,
    };
  }

  const history: PracticeHistoryItem[] = asked.flatMap((questionId) => {
    const item = byId.get(questionId);
    if (!item || questionId === currentId) return [];
    const own = attempts.filter((a) => a.questionId === questionId);
    return [
      {
        questionId,
        prompt: item.prompt,
        difficulty: item.difficulty,
        isCorrect: own.some((a) => a.isCorrect),
        tries: own.length,
        hintsUsed: hintsUsedOn(questionId).length,
        attemptId: own[own.length - 1].id,
      },
    ];
  });

  return {
    id: session.id,
    courseId: session.courseId,
    courseTitle: session.course.title,
    concept,
    mastery: mastery.get(concept.id) ?? null,
    finished,
    number: Math.min(plan.done + 1, Math.max(plan.total, 1)),
    total: plan.total,
    level: plan.level,
    question,
    history,
  };
}

export type AnswerReview = Source & {
  attemptId: string;
  prompt: string;
  type: QuestionKind;
  isCorrect: boolean;
  feedback: string;
  answerText: string;
  /** The additional explanation shown once the question is closed (FR-023). */
  explanation: string;
  /** Multiple choice only. */
  correctOption: string | null;
  hints: string[];
  /** Whether this answer moved the session's difficulty level (FR-027). */
  levelChange: "UP" | "DOWN" | null;
};

/**
 * The explanation for a closed question of this student's session. While the
 * student can still try again nothing is returned, so the answer stays hidden.
 */
export async function getAnswerReview(
  studentId: string,
  sessionId: string,
  attemptId: string
): Promise<AnswerReview | null> {
  const loaded = await loadSession(studentId, sessionId);
  if (!loaded) return null;
  const attempts = loaded.session.attempts;
  const index = attempts.findIndex((a) => a.id === attemptId);
  if (index < 0) return null;
  const attempt = attempts[index];
  const closed = loaded.session.endedAt !== null || isDone(attempt.questionId, attempts);
  if (!closed) return null;

  const question = await db.question.findUniqueOrThrow({
    where: { id: attempt.questionId },
    select: {
      prompt: true,
      type: true,
      explanation: true,
      sourcePage: true,
      material: { select: { id: true, fileName: true } },
      options: { where: { isCorrect: true }, select: { text: true } },
    },
  });
  const before = levelAfter(loaded.startLevel, attempts.slice(0, index));
  const after = levelAfter(loaded.startLevel, attempts.slice(0, index + 1));
  return {
    attemptId: attempt.id,
    prompt: question.prompt,
    type: question.type,
    isCorrect: attempt.isCorrect,
    feedback: attempt.feedback,
    answerText: attempt.answerText,
    explanation: question.explanation,
    correctOption: question.type === "MCQ" ? (question.options[0]?.text ?? null) : null,
    hints: loaded.session.hintUses
      .filter((use) => use.hint.questionId === attempt.questionId)
      .map((use) => use.hint.text),
    levelChange: after > before ? "UP" : after < before ? "DOWN" : null,
    ...sourceOf(question),
  };
}

// ─── Answering, hints and guidance ──────────────────────────────────────────

/**
 * Evaluates an answer to the current question and stores the attempt.
 * `closed` tells whether the question is finished (correct, or last try used).
 */
export async function submitPracticeAnswer(
  studentId: string,
  sessionId: string,
  input: { questionId: string; answer?: string; optionId?: string }
): Promise<PracticeResult<{ attemptId: string; closed: boolean }>> {
  const loaded = await loadSession(studentId, sessionId);
  if (!loaded) return { ok: false, error: "Practice session not found." };
  if (loaded.finished) return { ok: false, error: "This practice session is already complete." };
  if (loaded.plan.currentId !== input.questionId) {
    return { ok: false, error: "That question was already answered. Here is the current one." };
  }
  const question = await db.question.findUniqueOrThrow({
    where: { id: input.questionId },
    select: {
      id: true,
      type: true,
      difficulty: true,
      modelAnswer: true,
      sourcePage: true,
      material: { select: { id: true, fileName: true } },
      options: { select: { id: true, text: true, isCorrect: true } },
    },
  });

  let text = (input.answer ?? "").trim();
  let chosen: { id: string; text: string; isCorrect: boolean } | undefined;
  if (question.type === "MCQ") {
    chosen = question.options.find((option) => option.id === input.optionId);
    if (!chosen) return { ok: false, error: "Choose one of the options." };
    text = chosen.text;
  } else {
    const problem = checkWrittenAnswer(question.type, text);
    if (problem) return { ok: false, error: problem };
  }

  const evaluated = await evaluateAnswer(
    getAi(),
    {
      type: question.type,
      modelAnswer: question.modelAnswer,
      conceptName: loaded.concept.name,
      sourceLabel: sourceOf(question).sourceLabel,
    },
    { text, chosenOption: chosen }
  );
  const conceptId = loaded.concept.id;
  const previous = (await currentMastery(studentId, [conceptId])).get(conceptId) ?? null;
  const [attempt] = await db.$transaction([
    db.attempt.create({
      data: {
        sessionId,
        questionId: question.id,
        answerText: text,
        selectedOptionId: chosen?.id ?? null,
        isCorrect: evaluated.isCorrect,
        score: evaluated.score,
        feedback: evaluated.feedback,
        difficulty: question.difficulty,
      },
      select: { id: true },
    }),
    // FR-028: every evaluated answer records a new mastery value.
    db.masteryRecord.create({
      data: {
        studentId,
        conceptId,
        value: masteryAfterPractice(previous, {
          isCorrect: evaluated.isCorrect,
          score: evaluated.score,
          difficulty: question.difficulty,
        }),
        source: "PRACTICE",
      },
    }),
  ]);

  // The session ends with its last question.
  const after = await loadSession(studentId, sessionId);
  if (after && after.plan.currentId === null && after.session.endedAt === null) {
    await db.practiceSession.update({ where: { id: sessionId }, data: { endedAt: new Date() } });
  }
  const closed = isDone(question.id, [
    ...loaded.session.attempts,
    { questionId: question.id, isCorrect: evaluated.isCorrect },
  ]);
  return { ok: true, attemptId: attempt.id, closed };
}

/**
 * FR-022: reveals the next instructor-approved hint for the current question
 * and records that the student used it (FR-032, FR-059).
 */
export async function requestHint(
  studentId: string,
  sessionId: string,
  questionId: string
): Promise<PracticeResult<{ hint: string }>> {
  const loaded = await loadSession(studentId, sessionId);
  if (!loaded) return { ok: false, error: "Practice session not found." };
  if (loaded.finished || loaded.plan.currentId !== questionId) {
    return { ok: false, error: "Hints are only available for the current question." };
  }
  const used = new Set(loaded.session.hintUses.map((use) => use.hintId));
  const next = await db.hint.findFirst({
    where: { questionId, status: "APPROVED", id: { notIn: [...used] } },
    orderBy: { position: "asc" },
    select: { id: true, text: true },
  });
  if (!next) return { ok: false, error: "There are no more hints for this question." };
  await db.hintUsage.create({ data: { studentId, hintId: next.id, sessionId } });
  return { ok: true, hint: next.text };
}

/** FR-024: guidance on the current question. Nothing is stored. */
export async function askSchola(
  studentId: string,
  sessionId: string,
  message: string
): Promise<PracticeResult<Guidance>> {
  const text = message.trim();
  if (text.length === 0) return { ok: false, error: "Type a question first." };
  if (text.length > MAX_HELP_MESSAGE) {
    return { ok: false, error: `Keep your question under ${MAX_HELP_MESSAGE} characters.` };
  }
  const view = await getPractice(studentId, sessionId);
  if (!view) return { ok: false, error: "Practice session not found." };
  const guidance = await getAi().guide({
    message: text,
    conceptName: view.concept.name,
    sourceLabel: view.question?.sourceLabel ?? null,
    graded: false,
  });
  return { ok: true, ...guidance };
}

/** Ends an unfinished session early. What was answered stays in the practice log. */
export async function endPractice(studentId: string, sessionId: string): Promise<PracticeResult> {
  const { count } = await db.practiceSession.updateMany({
    where: { id: sessionId, studentId, kind: "PRACTICE", endedAt: null },
    data: { endedAt: new Date() },
  });
  return count === 1 ? { ok: true } : { ok: false, error: "Practice session not found." };
}
