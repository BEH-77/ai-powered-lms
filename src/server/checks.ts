import { getAi } from "@/lib/ai";
import { wordCount } from "@/lib/ai/text";
import { db } from "@/lib/db";
import { citation } from "@/lib/materials";
import { masteryAfterCheck } from "@/lib/mastery-rules";
import { OKAY_MIN } from "@/lib/rating";
import { currentMastery } from "@/server/mastery";

// Understanding checks (WF-04): the student picks concepts, explains each
// one in their own words and gets a Strong / Okay / Weak rating with a
// short explanation (FR-016, FR-017, FR-018). A session belongs to one
// student; every function here filters by that student's id (NFR-07).

export const MAX_CHECK_CONCEPTS = 6;
export const MAX_ANSWER_WORDS = 300;
export const MIN_ANSWER_WORDS = 3;

export type CheckResult<T = object> = ({ ok: true } & T) | { ok: false; error: string };

/** Published concepts of a course and whether a check question exists for each. */
export async function checkableConcepts(studentId: string, courseId: string) {
  const concepts = await db.concept.findMany({
    where: { courseId, status: "PUBLISHED" },
    orderBy: { createdAt: "asc" },
    select: {
      id: true,
      name: true,
      emphasized: true,
      _count: { select: { questions: { where: { status: "APPROVED", type: "EXPLANATION" } } } },
    },
  });
  const mastery = await currentMastery(
    studentId,
    concepts.map((c) => c.id)
  );
  return concepts.map((c) => ({
    id: c.id,
    name: c.name,
    emphasized: c.emphasized,
    mastery: mastery.get(c.id) ?? null,
    available: c._count.questions > 0,
  }));
}

/**
 * Starts a check: one approved free-text explanation question per selected
 * concept (FR-017), preferring questions the student has answered least.
 */
export async function startCheck(
  studentId: string,
  courseId: string,
  conceptIds: string[]
): Promise<CheckResult<{ sessionId: string }>> {
  const wanted = [...new Set(conceptIds)];
  if (wanted.length === 0) return { ok: false, error: "Choose at least one topic." };
  if (wanted.length > MAX_CHECK_CONCEPTS) {
    return { ok: false, error: `Choose at most ${MAX_CHECK_CONCEPTS} topics for one check.` };
  }
  const concepts = await db.concept.findMany({
    where: { id: { in: wanted }, courseId, status: "PUBLISHED" },
    orderBy: { createdAt: "asc" },
    select: {
      id: true,
      name: true,
      questions: {
        where: { status: "APPROVED", type: "EXPLANATION" },
        orderBy: [{ difficulty: "asc" }, { id: "asc" }],
        select: {
          id: true,
          _count: { select: { attempts: { where: { session: { studentId } } } } },
        },
      },
    },
  });
  if (concepts.length !== wanted.length) {
    return { ok: false, error: "Choose topics of this course." };
  }
  const without = concepts.find((c) => c.questions.length === 0);
  if (without) {
    return { ok: false, error: `"${without.name}" has no approved explanation question yet.` };
  }

  const session = await db.practiceSession.create({
    data: {
      studentId,
      courseId,
      kind: "CHECK",
      concepts: {
        create: concepts.map((concept, position) => ({
          conceptId: concept.id,
          position,
          questionId: [...concept.questions].sort(
            (a, b) => a._count.attempts - b._count.attempts
          )[0].id,
        })),
      },
    },
    select: { id: true },
  });
  return { ok: true, sessionId: session.id };
}

export type CheckItem = {
  conceptId: string;
  conceptName: string;
  question: {
    id: string;
    prompt: string;
    sourceLabel: string | null;
    material: { id: string; page: number } | null;
  };
  attempt: { score: number; feedback: string; answerText: string } | null;
};

export type CheckSession = {
  id: string;
  courseId: string;
  courseTitle: string;
  finished: boolean;
  items: CheckItem[];
  /** Index of the next unanswered item, or -1 when the check is finished. */
  current: number;
};

/** A check session of this student, or null (also for other students' sessions). */
export async function getCheck(studentId: string, sessionId: string): Promise<CheckSession | null> {
  const session = await db.practiceSession.findFirst({
    where: { id: sessionId, studentId, kind: "CHECK" },
    select: {
      id: true,
      courseId: true,
      course: { select: { title: true } },
      attempts: { select: { questionId: true, score: true, feedback: true, answerText: true } },
      concepts: {
        orderBy: { position: "asc" },
        select: {
          concept: { select: { id: true, name: true } },
          question: {
            select: {
              id: true,
              prompt: true,
              sourcePage: true,
              material: { select: { id: true, fileName: true } },
            },
          },
        },
      },
    },
  });
  if (!session) return null;

  const items: CheckItem[] = session.concepts.flatMap(({ concept, question }) => {
    if (!question) return [];
    const attempt = session.attempts.find((a) => a.questionId === question.id) ?? null;
    const hasSource = question.material !== null && question.sourcePage !== null;
    return [
      {
        conceptId: concept.id,
        conceptName: concept.name,
        question: {
          id: question.id,
          prompt: question.prompt,
          sourceLabel: hasSource
            ? citation({
                fileName: question.material!.fileName,
                pageStart: question.sourcePage!,
                pageEnd: question.sourcePage!,
              })
            : null,
          material: hasSource ? { id: question.material!.id, page: question.sourcePage! } : null,
        },
        attempt: attempt
          ? { score: attempt.score, feedback: attempt.feedback, answerText: attempt.answerText }
          : null,
      },
    ];
  });
  const current = items.findIndex((item) => item.attempt === null);
  return {
    id: session.id,
    courseId: session.courseId,
    courseTitle: session.course.title,
    finished: current === -1,
    items,
    current,
  };
}

/**
 * Evaluates the student's explanation for the current question, stores the
 * attempt and records the new mastery value for the concept (FR-018, FR-028).
 */
export async function submitCheckAnswer(
  studentId: string,
  sessionId: string,
  answer: string
): Promise<CheckResult> {
  const session = await getCheck(studentId, sessionId);
  if (!session) return { ok: false, error: "Check not found." };
  if (session.finished) return { ok: false, error: "This check is already complete." };
  const text = answer.trim();
  const length = wordCount(text);
  if (length < MIN_ANSWER_WORDS) {
    return { ok: false, error: "Write your explanation before submitting." };
  }
  if (length > MAX_ANSWER_WORDS) {
    return { ok: false, error: `Keep your explanation within ${MAX_ANSWER_WORDS} words (now ${length}).` };
  }

  const item = session.items[session.current];
  const question = await db.question.findUniqueOrThrow({
    where: { id: item.question.id },
    select: { modelAnswer: true, difficulty: true },
  });
  const rating = await getAi().rateExplanation({
    modelAnswer: question.modelAnswer,
    answer: text,
    sourceLabel: item.question.sourceLabel,
  });
  const previous = (await currentMastery(studentId, [item.conceptId])).get(item.conceptId) ?? null;
  const isLast = session.current === session.items.length - 1;

  await db.$transaction([
    db.attempt.create({
      data: {
        sessionId,
        questionId: item.question.id,
        answerText: text,
        isCorrect: rating.score >= OKAY_MIN,
        score: rating.score,
        feedback: rating.feedback,
        difficulty: question.difficulty,
      },
    }),
    db.masteryRecord.create({
      data: {
        studentId,
        conceptId: item.conceptId,
        value: masteryAfterCheck(previous, rating.score),
        source: "CHECK",
      },
    }),
    ...(isLast
      ? [db.practiceSession.update({ where: { id: sessionId }, data: { endedAt: new Date() } })]
      : []),
  ]);
  return { ok: true };
}
