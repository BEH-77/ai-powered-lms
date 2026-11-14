import { daysUntil } from "@/lib/dates";
import { db } from "@/lib/db";
import { citation } from "@/lib/materials";
import type { HistorySession } from "@/lib/practice-history";
import {
  compareChecks,
  conceptTrend,
  weekEnds,
  weeklyAverages,
  valueAt,
  type CheckComparison,
  type Trend,
  type WeekPoint,
} from "@/lib/progress";
import { buildStudyPlan, type PlanSource, type PlanStep } from "@/lib/study-plan";
import type { ConceptStanding, UpcomingItem } from "@/server/student-courses";

// A student's own progress (WF-03, WF-07): study plan, mastery history,
// before/after of understanding checks and the practice log. Everything is
// read by the student's id; nothing here shows another student's data (NFR-07).

/** FR-030: the study plan for one course, from the concept standings already loaded. */
export async function getStudyPlan(
  concepts: ConceptStanding[],
  upcoming: UpcomingItem[],
  now: Date
): Promise<PlanStep[]> {
  const sources = await db.conceptSource.findMany({
    where: { conceptId: { in: concepts.map((c) => c.id) } },
    orderBy: [{ material: { createdAt: "asc" } }, { pageStart: "asc" }],
    select: {
      conceptId: true,
      materialId: true,
      pageStart: true,
      pageEnd: true,
      material: { select: { fileName: true } },
    },
  });
  const firstSource = new Map<string, PlanSource>();
  for (const source of sources) {
    if (firstSource.has(source.conceptId)) continue;
    firstSource.set(source.conceptId, {
      materialId: source.materialId,
      page: source.pageStart,
      label: citation({
        fileName: source.material.fileName,
        pageStart: source.pageStart,
        pageEnd: source.pageEnd,
      }),
    });
  }
  return buildStudyPlan(
    concepts.map((concept) => {
      const next = upcoming.find((item) => item.conceptIds.includes(concept.id));
      return { ...concept, daysToAssessment: next ? daysUntil(next.at, now) : null };
    }),
    firstSource
  );
}

const SOURCE_LABEL = {
  BASELINE: "starting point",
  PRACTICE: "practice",
  CHECK: "understanding check",
  ASSESSMENT: "assessment",
} as const;

export type ConceptProgress = {
  id: string;
  name: string;
  emphasized: boolean;
  trend: Trend;
  /** Mastery at the end of each of the last weeks (null = not rated by then). */
  weekly: (number | null)[];
  /** The most recent measurements, newest first (FR-029). */
  measurements: { at: Date; value: number; source: string }[];
  measurementCount: number;
};

export type CourseProgress = { weeks: WeekPoint[]; concepts: ConceptProgress[] };

/** FR-029: past mastery measurements of one student in one course. */
export async function getProgress(
  studentId: string,
  courseId: string,
  now: Date
): Promise<CourseProgress> {
  const concepts = await db.concept.findMany({
    where: { courseId, status: "PUBLISHED" },
    orderBy: { createdAt: "asc" },
    select: { id: true, name: true, emphasized: true },
  });
  const records = await db.masteryRecord.findMany({
    where: { studentId, conceptId: { in: concepts.map((c) => c.id) }, recordedAt: { lte: now } },
    orderBy: { recordedAt: "asc" },
    select: { conceptId: true, value: true, source: true, recordedAt: true },
  });
  const ends = weekEnds(now);
  return {
    weeks: weeklyAverages(
      records,
      concepts.map((c) => c.id),
      now
    ),
    concepts: concepts.map((concept) => {
      const own = records.filter((r) => r.conceptId === concept.id);
      return {
        ...concept,
        trend: conceptTrend(own.map((r) => r.value)),
        weekly: ends.map((end) => valueAt(own, end)),
        measurements: own
          .slice(-8)
          .reverse()
          .map((r) => ({ at: r.recordedAt, value: r.value, source: SOURCE_LABEL[r.source] })),
        measurementCount: own.length,
      };
    }),
  };
}

export type CheckHistory = CheckComparison & {
  conceptId: string;
  conceptName: string;
  previousAt: Date | null;
  latestAt: Date;
  /** How many times the concept was checked. */
  checks: number;
};

/** FR-031: previous and latest understanding-check rating for each checked concept. */
export async function getCheckComparisons(
  studentId: string,
  courseId: string
): Promise<CheckHistory[]> {
  const attempts = await db.attempt.findMany({
    where: { session: { studentId, courseId, kind: "CHECK" } },
    orderBy: { createdAt: "asc" },
    select: {
      score: true,
      createdAt: true,
      question: { select: { concept: { select: { id: true, name: true, createdAt: true } } } },
    },
  });
  const byConcept = new Map<string, typeof attempts>();
  for (const attempt of attempts) {
    const id = attempt.question.concept.id;
    byConcept.set(id, [...(byConcept.get(id) ?? []), attempt]);
  }
  return [...byConcept.values()]
    .sort(
      (a, b) =>
        a[0].question.concept.createdAt.getTime() - b[0].question.concept.createdAt.getTime() ||
        a[0].question.concept.name.localeCompare(b[0].question.concept.name)
    )
    .map((own) => {
      const comparison = compareChecks(own.map((a) => a.score))!;
      return {
        ...comparison,
        conceptId: own[0].question.concept.id,
        conceptName: own[0].question.concept.name,
        previousAt: own.length > 1 ? own[own.length - 2].createdAt : null,
        latestAt: own[own.length - 1].createdAt,
        checks: own.length,
      };
    });
}

/**
 * FR-032: everything the student practised — sessions with their dates,
 * concepts, answers and hints — newest first. Used by the practice log and
 * by the PDF export.
 */
export async function getPracticeHistory(
  studentId: string,
  limit?: number
): Promise<HistorySession[]> {
  const sessions = await db.practiceSession.findMany({
    where: { studentId },
    orderBy: { startedAt: "desc" },
    take: limit,
    select: {
      id: true,
      kind: true,
      startedAt: true,
      endedAt: true,
      course: { select: { code: true, title: true } },
      concepts: { orderBy: { position: "asc" }, select: { concept: { select: { name: true } } } },
      attempts: {
        orderBy: { createdAt: "asc" },
        select: {
          createdAt: true,
          questionId: true,
          answerText: true,
          isCorrect: true,
          score: true,
          difficulty: true,
          question: {
            select: { prompt: true, type: true, concept: { select: { name: true } } },
          },
        },
      },
      hintUses: {
        where: { studentId },
        orderBy: { createdAt: "asc" },
        select: { createdAt: true, hint: { select: { text: true, questionId: true } } },
      },
    },
  });
  return sessions.map((session) => ({
    id: session.id,
    kind: session.kind,
    startedAt: session.startedAt,
    endedAt: session.endedAt,
    courseCode: session.course.code,
    courseTitle: session.course.title,
    conceptNames: session.concepts.map((c) => c.concept.name),
    attempts: session.attempts.map((attempt) => ({
      at: attempt.createdAt,
      questionId: attempt.questionId,
      prompt: attempt.question.prompt,
      type: attempt.question.type,
      conceptName: attempt.question.concept.name,
      difficulty: attempt.difficulty,
      answerText: attempt.answerText,
      isCorrect: attempt.isCorrect,
      score: attempt.score,
    })),
    hints: session.hintUses.map((use) => ({
      at: use.createdAt,
      text: use.hint.text,
      questionId: use.hint.questionId,
    })),
  }));
}
