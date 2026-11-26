import { getAi } from "@/lib/ai";
import { breakdownByConcept, totalPercent, type ScoresParse } from "@/lib/assessments";
import { db } from "@/lib/db";
import { canShowAggregate } from "@/lib/privacy";

// Assessments taken outside Schola: the instructor imports question scores
// and maps questions to concepts (FR-019); after release, each student sees
// their own concept-level breakdown (FR-020, FR-021).
// Instructor functions take a courseId that the caller has already checked
// (NFR-08); student functions filter by the student's id and section (NFR-07).

export type Result<T = object> = ({ ok: true; message: string } & T) | { ok: false; error: string };

// ─── Instructor side ────────────────────────────────────────────────────────

export async function listAssessments(courseId: string) {
  const assessments = await db.assessment.findMany({
    where: { courseId },
    orderBy: { scheduledAt: "desc" },
    select: {
      id: true,
      title: true,
      scheduledAt: true,
      releasedAt: true,
      section: { select: { name: true } },
      questions: { select: { id: true, conceptId: true, _count: { select: { scores: true } } } },
    },
  });
  return assessments.map((a) => ({
    id: a.id,
    title: a.title,
    scheduledAt: a.scheduledAt,
    releasedAt: a.releasedAt,
    sectionName: a.section.name,
    questionCount: a.questions.length,
    unmapped: a.questions.filter((q) => q.conceptId === null).length,
    hasScores: a.questions.some((q) => q._count.scores > 0),
  }));
}

export async function createAssessment(
  courseId: string,
  input: { title: string; sectionId: string; scheduledAt: Date | null }
): Promise<Result<{ assessmentId: string }>> {
  const title = input.title.trim();
  if (title.length < 2 || title.length > 80) {
    return { ok: false, error: "Enter a title of 2 to 80 characters, for example Quiz 3." };
  }
  if (!input.scheduledAt) return { ok: false, error: "Enter the date and time of the assessment." };
  const section = await db.section.findFirst({
    where: { id: input.sectionId, courseId },
    select: { id: true },
  });
  if (!section) return { ok: false, error: "Choose a section of this course." };
  const assessment = await db.assessment.create({
    data: { courseId, sectionId: section.id, title, scheduledAt: input.scheduledAt },
    select: { id: true },
  });
  return { ok: true, message: `${title} created.`, assessmentId: assessment.id };
}

export async function getAssessmentAdmin(courseId: string, assessmentId: string) {
  const assessment = await db.assessment.findFirst({
    where: { id: assessmentId, courseId },
    select: {
      id: true,
      title: true,
      scheduledAt: true,
      releasedAt: true,
      section: {
        select: { id: true, name: true, _count: { select: { enrollments: true } } },
      },
      questions: {
        orderBy: { position: "asc" },
        select: {
          id: true,
          label: true,
          maxPoints: true,
          conceptId: true,
          scores: { select: { studentId: true, points: true } },
        },
      },
    },
  });
  if (!assessment) return null;
  const studentIds = new Set(assessment.questions.flatMap((q) => q.scores.map((s) => s.studentId)));
  return {
    id: assessment.id,
    title: assessment.title,
    scheduledAt: assessment.scheduledAt,
    releasedAt: assessment.releasedAt,
    section: {
      id: assessment.section.id,
      name: assessment.section.name,
      size: assessment.section._count.enrollments,
    },
    studentsWithScores: studentIds.size,
    questions: assessment.questions.map((q) => ({
      id: q.id,
      label: q.label,
      maxPoints: q.maxPoints,
      conceptId: q.conceptId,
      scoreCount: q.scores.length,
      /** Average share of the points earned; hidden for groups under five (NFR-11). */
      averagePercent:
        canShowAggregate(q.scores.length) && q.maxPoints > 0
          ? Math.round(
              (q.scores.reduce((sum, s) => sum + Math.min(s.points, q.maxPoints), 0) /
                (q.scores.length * q.maxPoints)) *
                100
            )
          : null,
    })),
  };
}

/**
 * FR-019: stores the scores of a parsed CSV. Question columns are matched
 * by label: new labels become new questions, existing ones keep their
 * concept mapping. Only students of the assessment's section are accepted.
 */
export async function importScores(
  courseId: string,
  assessmentId: string,
  parsed: ScoresParse
): Promise<Result<{ problems: string[] }>> {
  const assessment = await db.assessment.findFirst({
    where: { id: assessmentId, courseId },
    select: {
      id: true,
      releasedAt: true,
      section: { select: { enrollments: { select: { user: { select: { id: true, email: true } } } } } },
      questions: { select: { id: true, label: true, maxPoints: true, position: true } },
    },
  });
  if (!assessment) return { ok: false, error: "Assessment not found." };
  if (assessment.releasedAt) {
    return { ok: false, error: "The results are already released; scores can no longer be imported." };
  }
  if (parsed.rows.length === 0) {
    return { ok: false, error: parsed.problems[0] ?? "No student scores were found in the file." };
  }

  const studentByEmail = new Map(
    assessment.section.enrollments.map((e) => [e.user.email.toLowerCase(), e.user.id])
  );
  const problems = [...parsed.problems];

  // Maximum points: the "max" row if present, else the existing value, else
  // the highest score found in the column.
  const highest = parsed.labels.map((_, index) =>
    Math.max(0, ...parsed.rows.map((row) => row.points[index] ?? 0))
  );
  const questionIdByIndex: string[] = [];
  const maxByIndex: number[] = [];
  let nextPosition = Math.max(0, ...assessment.questions.map((q) => q.position)) + 1;
  for (const [index, label] of parsed.labels.entries()) {
    const existing = assessment.questions.find(
      (q) => q.label.toLowerCase() === label.toLowerCase()
    );
    const max = parsed.max?.[index] ?? existing?.maxPoints ?? highest[index];
    if (max <= 0) {
      return { ok: false, error: `Column ${label}: the maximum points cannot be 0.` };
    }
    if (existing) {
      if (existing.maxPoints !== max) {
        await db.assessmentQuestion.update({ where: { id: existing.id }, data: { maxPoints: max } });
      }
      questionIdByIndex[index] = existing.id;
    } else {
      const created = await db.assessmentQuestion.create({
        data: { assessmentId, label, maxPoints: max, position: nextPosition++ },
        select: { id: true },
      });
      questionIdByIndex[index] = created.id;
    }
    maxByIndex[index] = max;
  }

  let imported = 0;
  for (const row of parsed.rows) {
    const studentId = studentByEmail.get(row.email);
    if (!studentId) {
      problems.push(`Line ${row.line}: ${row.email} is not enrolled in this section.`);
      continue;
    }
    const tooHigh = parsed.labels.filter(
      (_, index) => row.points[index] !== null && row.points[index]! > maxByIndex[index]
    );
    if (tooHigh.length > 0) {
      problems.push(`Line ${row.line}: ${row.email} has more than the maximum on ${tooHigh.join(", ")}.`);
      continue;
    }
    for (const [index, points] of row.points.entries()) {
      if (points === null) continue;
      const key = { questionId: questionIdByIndex[index], studentId };
      await db.assessmentScore.upsert({
        where: { questionId_studentId: key },
        update: { points },
        create: { ...key, points },
      });
    }
    imported += 1;
  }
  return {
    ok: true,
    message: `Scores imported for ${imported} student${imported === 1 ? "" : "s"} on ${parsed.labels.length} question${parsed.labels.length === 1 ? "" : "s"}.`,
    problems,
  };
}

/** FR-019: saves which concept each question tests, and its maximum points. */
export async function saveQuestionMapping(
  courseId: string,
  assessmentId: string,
  rows: { questionId: string; conceptId: string | null; maxPoints: number }[]
): Promise<Result> {
  const assessment = await db.assessment.findFirst({
    where: { id: assessmentId, courseId },
    select: { releasedAt: true, questions: { select: { id: true } } },
  });
  if (!assessment) return { ok: false, error: "Assessment not found." };
  if (assessment.releasedAt) {
    return { ok: false, error: "The results are already released; the mapping can no longer change." };
  }
  const conceptIds = new Set(
    (
      await db.concept.findMany({ where: { courseId, status: "PUBLISHED" }, select: { id: true } })
    ).map((c) => c.id)
  );
  const own = new Set(assessment.questions.map((q) => q.id));
  for (const row of rows) {
    if (!own.has(row.questionId)) return { ok: false, error: "Question not found." };
    if (row.conceptId !== null && !conceptIds.has(row.conceptId)) {
      return { ok: false, error: "Choose published concepts of this course." };
    }
    if (!Number.isFinite(row.maxPoints) || row.maxPoints <= 0 || row.maxPoints > 1000) {
      return { ok: false, error: "Maximum points must be a number above 0." };
    }
  }
  await db.$transaction(
    rows.map((row) =>
      db.assessmentQuestion.update({
        where: { id: row.questionId },
        data: { conceptId: row.conceptId, maxPoints: row.maxPoints },
      })
    )
  );
  return { ok: true, message: "Question mapping saved." };
}

/**
 * Releases the results to the students of the section: writes the reason
 * for the points lost on each concept (FR-020) and sets the release date.
 */
export async function releaseAssessment(courseId: string, assessmentId: string): Promise<Result> {
  const assessment = await db.assessment.findFirst({
    where: { id: assessmentId, courseId },
    select: {
      id: true,
      title: true,
      releasedAt: true,
      questions: {
        select: {
          id: true,
          maxPoints: true,
          conceptId: true,
          concept: { select: { name: true } },
          scores: { select: { studentId: true, points: true } },
        },
      },
    },
  });
  if (!assessment) return { ok: false, error: "Assessment not found." };
  if (assessment.releasedAt) return { ok: false, error: "These results are already released." };
  if (!assessment.questions.some((q) => q.scores.length > 0)) {
    return { ok: false, error: "Import the scores before releasing the results." };
  }
  if (assessment.questions.some((q) => q.conceptId === null)) {
    return { ok: false, error: "Map every question to a concept before releasing the results." };
  }

  const conceptName = new Map(assessment.questions.map((q) => [q.conceptId!, q.concept!.name]));
  const studentIds = [...new Set(assessment.questions.flatMap((q) => q.scores.map((s) => s.studentId)))];
  const feedback: { assessmentId: string; studentId: string; conceptId: string; reason: string }[] = [];
  for (const studentId of studentIds) {
    const scores = new Map(
      assessment.questions.flatMap((q) =>
        q.scores.filter((s) => s.studentId === studentId).map((s) => [q.id, s.points] as const)
      )
    );
    for (const part of breakdownByConcept(assessment.questions, scores)) {
      feedback.push({
        assessmentId,
        studentId,
        conceptId: part.conceptId,
        reason: await getAi().explainLostPoints({
          conceptName: conceptName.get(part.conceptId) ?? "",
          earned: part.earned,
          max: part.max,
        }),
      });
    }
  }
  await db.$transaction([
    db.assessmentFeedback.deleteMany({ where: { assessmentId } }),
    db.assessmentFeedback.createMany({ data: feedback }),
    db.assessment.update({ where: { id: assessmentId }, data: { releasedAt: new Date() } }),
  ]);
  return {
    ok: true,
    message: `${assessment.title} released to ${studentIds.length} student${studentIds.length === 1 ? "" : "s"}.`,
  };
}

// ─── Student side ───────────────────────────────────────────────────────────

/** Released assessments of the student's own sections for which they have a score. */
export async function releasedAssessmentsFor(studentId: string, courseId?: string) {
  const assessments = await db.assessment.findMany({
    where: {
      releasedAt: { not: null },
      courseId,
      section: { enrollments: { some: { userId: studentId } } },
      questions: { some: { scores: { some: { studentId } } } },
    },
    orderBy: { scheduledAt: "desc" },
    select: {
      id: true,
      title: true,
      courseId: true,
      course: { select: { title: true } },
      releasedAt: true,
      scheduledAt: true,
      questions: {
        select: { id: true, maxPoints: true, scores: { where: { studentId }, select: { points: true } } },
      },
    },
  });
  return assessments.map((a) => ({
    id: a.id,
    title: a.title,
    courseId: a.courseId,
    courseTitle: a.course.title,
    scheduledAt: a.scheduledAt,
    releasedAt: a.releasedAt!,
    percent: totalPercent(
      a.questions,
      new Map(a.questions.flatMap((q) => q.scores.map((s) => [q.id, s.points] as const)))
    ),
  }));
}

export type StudentBreakdownRow = {
  conceptId: string;
  conceptName: string;
  emphasized: boolean;
  lost: number;
  max: number;
  percent: number;
  reason: string;
  /** Section average for the concept, or null when hidden for privacy (FR-021). */
  sectionPercent: number | null;
};

/**
 * FR-020 / FR-021: one student's released result. Returns null unless the
 * assessment is released, belongs to the student's section and the student
 * has scores in it, so nothing leaks about other students or drafts.
 */
export async function getStudentBreakdown(studentId: string, assessmentId: string) {
  const assessment = await db.assessment.findFirst({
    where: {
      id: assessmentId,
      releasedAt: { not: null },
      section: { enrollments: { some: { userId: studentId } } },
    },
    select: {
      id: true,
      title: true,
      scheduledAt: true,
      course: { select: { id: true, title: true } },
      feedback: { where: { studentId }, select: { conceptId: true, reason: true } },
      questions: {
        // Concepts are listed in the order of the questions; without this the
        // database may return them in any order.
        orderBy: { position: "asc" },
        select: {
          id: true,
          maxPoints: true,
          conceptId: true,
          concept: { select: { name: true, emphasized: true } },
          scores: { select: { studentId: true, points: true } },
        },
      },
    },
  });
  if (!assessment) return null;

  const scoresOf = (id: string) =>
    new Map(
      assessment.questions.flatMap((q) =>
        q.scores.filter((s) => s.studentId === id).map((s) => [q.id, s.points] as const)
      )
    );
  const mine = scoresOf(studentId);
  if (mine.size === 0) return null;

  // Section averages per concept, only computed over students with scores.
  const groupIds = [...new Set(assessment.questions.flatMap((q) => q.scores.map((s) => s.studentId)))];
  const groupSize = groupIds.length;
  const sums = new Map<string, { earned: number; max: number }>();
  for (const id of groupIds) {
    for (const part of breakdownByConcept(assessment.questions, scoresOf(id))) {
      const entry = sums.get(part.conceptId) ?? { earned: 0, max: 0 };
      entry.earned += part.earned;
      entry.max += part.max;
      sums.set(part.conceptId, entry);
    }
  }

  const info = new Map(assessment.questions.map((q) => [q.conceptId, q.concept]));
  const reasons = new Map(assessment.feedback.map((f) => [f.conceptId, f.reason]));
  const rows: StudentBreakdownRow[] = breakdownByConcept(assessment.questions, mine).map((part) => {
    const sum = sums.get(part.conceptId);
    return {
      conceptId: part.conceptId,
      conceptName: info.get(part.conceptId)?.name ?? "",
      emphasized: info.get(part.conceptId)?.emphasized ?? false,
      lost: part.lost,
      max: part.max,
      percent: part.percent,
      reason: reasons.get(part.conceptId) ?? "",
      // Only shown when at least five students have scores (FR-021, NFR-11).
      sectionPercent:
        sum && sum.max > 0 && canShowAggregate(groupSize)
          ? Math.round((sum.earned / sum.max) * 100)
          : null,
    };
  });

  return {
    id: assessment.id,
    title: assessment.title,
    scheduledAt: assessment.scheduledAt,
    course: assessment.course,
    percent: totalPercent(assessment.questions, mine),
    sectionAggregateShown: canShowAggregate(groupSize),
    rows,
  };
}
