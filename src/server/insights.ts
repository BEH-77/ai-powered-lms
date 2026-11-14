import { getAi } from "@/lib/ai";
import { toCsv } from "@/lib/csv";
import { db } from "@/lib/db";
import {
  assessmentConceptStats,
  insightCandidates,
  insightDetail,
  questionStats,
  type ResponseRow,
} from "@/lib/insights";
import { canShowAggregate } from "@/lib/privacy";
import { QUESTION_TYPE_LABEL, type QuestionKind } from "@/lib/questions";
import { studentIdsOf } from "@/server/access";
import { weakByConcept } from "@/server/class-stats";

// Class insights for instructors (WF-11). Callers must have checked that the
// instructor teaches the course (NFR-08). Nothing here names a student, and
// every percentage is hidden for groups under five (NFR-11).

export type Result = { ok: true; message: string } | { ok: false; error: string };

// ─── Filters (FR-034) ───────────────────────────────────────────────────────

export type InsightScope = {
  sectionId?: string;
  assessmentId?: string;
  /** FR-056: an assignment whose approved grades the view is based on. */
  assignmentId?: string;
};

export async function insightFilters(courseId: string) {
  const [sections, assessments, assignments] = await Promise.all([
    db.section.findMany({
      where: { courseId },
      orderBy: { name: "asc" },
      select: { id: true, name: true, _count: { select: { enrollments: true } } },
    }),
    db.assessment.findMany({
      where: { courseId, questions: { some: { scores: { some: {} } } } },
      orderBy: { scheduledAt: "asc" },
      select: { id: true, title: true, scheduledAt: true, section: { select: { name: true } } },
    }),
    // FR-056: assignments with at least one correction an instructor approved.
    db.assignment.findMany({
      where: {
        courseId,
        status: "PUBLISHED",
        dueAt: { not: null },
        submissions: { some: { grade: { status: "APPROVED" } } },
      },
      orderBy: { dueAt: "asc" },
      select: { id: true, title: true, dueAt: true, section: { select: { name: true } } },
    }),
  ]);
  return {
    sections: sections.map((s) => ({ id: s.id, name: s.name, size: s._count.enrollments })),
    assessments: assessments.map((a) => ({
      id: a.id,
      title: a.title,
      scheduledAt: a.scheduledAt,
      sectionName: a.section.name,
    })),
    assignments: assignments.map((a) => ({
      id: a.id,
      title: a.title,
      dueAt: a.dueAt!,
      sectionName: a.section.name,
    })),
  };
}

/**
 * FR-056: an assignment in the shape of an assessment — its questions with the
 * concept each one tests and, as scores, the final points of the corrections
 * an instructor approved. AI drafts are not grades and are left out.
 */
async function gradedAssignment(courseId: string, assignmentId: string) {
  const assignment = await db.assignment.findFirst({
    where: { id: assignmentId, courseId, status: "PUBLISHED" },
    select: {
      id: true,
      title: true,
      sectionId: true,
      section: { select: { name: true } },
      questions: {
        orderBy: { position: "asc" },
        select: {
          id: true,
          maxPoints: true,
          conceptId: true,
          concept: { select: { name: true } },
          gradeItems: {
            where: { grade: { status: "APPROVED" } },
            select: {
              finalPoints: true,
              grade: { select: { submission: { select: { studentId: true } } } },
            },
          },
        },
      },
    },
  });
  if (!assignment) return null;
  return {
    id: assignment.id,
    title: assignment.title,
    sectionId: assignment.sectionId,
    section: assignment.section,
    questions: assignment.questions.map((q, index) => ({
      id: q.id,
      label: `Question ${index + 1}`,
      maxPoints: q.maxPoints,
      conceptId: q.conceptId,
      concept: q.concept,
      scores: q.gradeItems.map((item) => ({
        studentId: item.grade.submission.studentId,
        points: item.finalPoints ?? 0,
      })),
    })),
  };
}

/** The students a view is about. Ids of another course are ignored. */
async function resolveScope(courseId: string, scope: InsightScope) {
  const imported = scope.assessmentId
    ? await db.assessment.findFirst({
        where: { id: scope.assessmentId, courseId },
        select: {
          id: true,
          title: true,
          sectionId: true,
          section: { select: { name: true } },
          questions: {
            orderBy: { position: "asc" },
            select: {
              id: true,
              label: true,
              maxPoints: true,
              conceptId: true,
              concept: { select: { name: true } },
              scores: { select: { studentId: true, points: true } },
            },
          },
        },
      })
    : null;
  const graded =
    !imported && scope.assignmentId ? await gradedAssignment(courseId, scope.assignmentId) : null;
  const assessment = imported ?? graded;
  const work = imported ? ("assessment" as const) : graded ? ("assignment" as const) : null;
  const section = assessment
    ? { id: assessment.sectionId, name: assessment.section.name }
    : scope.sectionId
      ? await db.section.findFirst({
          where: { id: scope.sectionId, courseId },
          select: { id: true, name: true },
        })
      : null;
  const studentIds = await studentIdsOf(section ? { sectionId: section.id } : { courseId });
  return { assessment, work, section, studentIds };
}

// ─── Overview (FR-034, FR-035, FR-056) ──────────────────────────────────────

export type WeakRow = {
  conceptId: string;
  conceptName: string;
  emphasized: boolean;
  weak: number;
  /** Students the percentage is taken over. */
  students: number;
  percentWeak: number | null;
  /** Only for an assessment: average share of the concept's points lost (FR-056). */
  percentLost: number | null;
};

export type QuestionRow = {
  id: string;
  /** "Q3" for an assessment question, otherwise the question text. */
  label: string;
  conceptName: string;
  format: string | null;
  difficulty: number | null;
  students: number;
  percentCorrect: number | null;
  meanAttempts: number | null;
  commonIncorrect: { text: string; students: number }[];
};

export type ClassOverview = {
  /** What the percentages are based on. */
  basis: "MASTERY" | "ASSESSMENT";
  /** With the ASSESSMENT basis: imported scores, or the approved grades of an assignment (FR-056). */
  work: "assessment" | "assignment" | null;
  scopeLabel: string;
  groupSize: number;
  /** True when the group is under five students: no statistics are shown. */
  hidden: boolean;
  weak: WeakRow[];
  questions: QuestionRow[];
};

async function loadResponses(courseId: string, studentIds: string[]): Promise<ResponseRow[]> {
  if (studentIds.length === 0) return [];
  const attempts = await db.attempt.findMany({
    where: { session: { courseId, studentId: { in: studentIds } } },
    orderBy: { createdAt: "asc" },
    select: {
      questionId: true,
      answerText: true,
      selectedOptionId: true,
      isCorrect: true,
      createdAt: true,
      session: { select: { studentId: true } },
      question: { select: { conceptId: true, type: true } },
    },
  });
  return attempts.map((a) => ({
    written: a.question.type !== "MCQ",
    studentId: a.session.studentId,
    questionId: a.questionId,
    conceptId: a.question.conceptId,
    answer: a.answerText,
    isCorrect: a.isCorrect,
    at: a.createdAt,
  }));
}

async function practiceQuestionRows(courseId: string, studentIds: string[]): Promise<QuestionRow[]> {
  const stats = questionStats(await loadResponses(courseId, studentIds));
  const questions = await db.question.findMany({
    where: { id: { in: stats.map((s) => s.questionId) } },
    select: {
      id: true,
      prompt: true,
      type: true,
      difficulty: true,
      concept: { select: { name: true } },
    },
  });
  const byId = new Map(questions.map((q) => [q.id, q]));
  return stats
    .flatMap((stat) => {
      const question = byId.get(stat.questionId);
      if (!question) return [];
      return [
        {
          id: question.id,
          label: question.prompt,
          conceptName: question.concept.name,
          format: QUESTION_TYPE_LABEL[question.type as QuestionKind],
          difficulty: question.difficulty,
          students: stat.students,
          percentCorrect: stat.percentCorrect,
          meanAttempts: stat.meanAttempts,
          commonIncorrect: stat.commonIncorrect,
        },
      ];
    })
    .sort(
      (a, b) =>
        (a.percentCorrect ?? 101) - (b.percentCorrect ?? 101) || a.label.localeCompare(b.label)
    );
}

/** FR-034 / FR-035 / FR-056: the numbers for one course, section or assessment. */
export async function getClassOverview(
  courseId: string,
  scope: InsightScope = {}
): Promise<ClassOverview> {
  const { assessment, work, section, studentIds } = await resolveScope(courseId, scope);
  const groupSize = studentIds.length;
  const hidden = !canShowAggregate(groupSize);

  if (assessment) {
    const scores = assessment.questions.flatMap((q) =>
      q.scores.map((s) => ({ questionId: q.id, studentId: s.studentId, points: s.points }))
    );
    const concepts = await db.concept.findMany({
      where: { courseId, status: "PUBLISHED" },
      orderBy: { createdAt: "asc" },
      select: { id: true, name: true, emphasized: true },
    });
    const stats = new Map(
      assessmentConceptStats(assessment.questions, scores).map((s) => [s.conceptId, s])
    );
    return {
      basis: "ASSESSMENT",
      work,
      scopeLabel: `${assessment.title} · ${assessment.section.name}`,
      groupSize,
      hidden,
      weak: concepts
        .flatMap((concept) => {
          const stat = stats.get(concept.id);
          if (!stat) return [];
          return [
            {
              conceptId: concept.id,
              conceptName: concept.name,
              emphasized: concept.emphasized,
              weak: stat.weak,
              students: stat.students,
              percentWeak: stat.percentWeak,
              percentLost: stat.percentLost,
            },
          ];
        })
        .sort((a, b) => (b.percentWeak ?? -1) - (a.percentWeak ?? -1)),
      questions: assessment.questions.map((q) => ({
        id: q.id,
        label: q.label,
        conceptName: q.concept?.name ?? "No concept mapped",
        format: null,
        difficulty: null,
        students: q.scores.length,
        // "Correct" on an imported score: the average share of the points earned.
        percentCorrect:
          canShowAggregate(q.scores.length) && q.maxPoints > 0
            ? Math.round(
                (q.scores.reduce((sum, s) => sum + Math.min(s.points, q.maxPoints), 0) /
                  (q.scores.length * q.maxPoints)) *
                  100
              )
            : null,
        meanAttempts: null,
        commonIncorrect: [],
      })),
    };
  }

  const stats = await weakByConcept(courseId, studentIds);
  return {
    basis: "MASTERY",
    work: null,
    scopeLabel: section ? section.name : "All sections",
    groupSize,
    hidden,
    weak: stats
      .map((s) => ({
        conceptId: s.conceptId,
        conceptName: s.conceptName,
        emphasized: s.emphasized,
        weak: s.weak,
        students: s.groupSize,
        percentWeak: s.percentWeak,
        percentLost: null,
      }))
      .sort((a, b) => (b.percentWeak ?? -1) - (a.percentWeak ?? -1)),
    questions: hidden ? [] : await practiceQuestionRows(courseId, studentIds),
  };
}

// ─── Proposed misconceptions (FR-036 – FR-038, FR-061) ──────────────────────

/**
 * FR-036: asks the AI to name the recurring gaps found in the responses of
 * the whole course. Proposals are replaced; insights the instructor already
 * accepted or dismissed are never touched.
 */
export async function generateInsights(courseId: string): Promise<Result> {
  const students = await db.user.findMany({
    where: { enrollments: { some: { section: { courseId } } } },
    select: { id: true, name: true },
  });
  const rows = await loadResponses(
    courseId,
    students.map((s) => s.id)
  );
  const candidates = insightCandidates(
    rows,
    students.map((s) => s.name)
  );
  const [concepts, existing] = await Promise.all([
    db.concept.findMany({ where: { courseId }, select: { id: true, name: true } }),
    db.insight.findMany({ where: { courseId }, select: { id: true, conceptId: true, status: true } }),
  ]);
  const nameOf = new Map(concepts.map((c) => [c.id, c.name]));
  const reviewed = new Set(existing.filter((i) => i.status !== "PROPOSED").map((i) => i.conceptId));
  const proposed = new Map(
    existing.filter((i) => i.status === "PROPOSED").map((i) => [i.conceptId, i.id])
  );

  let written = 0;
  const kept = new Set<string>();
  for (const candidate of candidates) {
    const conceptName = nameOf.get(candidate.conceptId);
    if (!conceptName || reviewed.has(candidate.conceptId)) continue;
    const title = await getAi().nameMisconception({
      conceptName,
      incorrectAnswers: candidate.incorrectAnswers,
    });
    const data = {
      title,
      detail: insightDetail(candidate),
      affected: candidate.affected,
      answered: candidate.answered,
    };
    const evidence = candidate.evidence.map((e, position) => ({ ...e, position }));
    const id = proposed.get(candidate.conceptId);
    if (id) {
      await db.$transaction([
        db.insightEvidence.deleteMany({ where: { insightId: id } }),
        db.insight.update({ where: { id }, data: { ...data, evidence: { create: evidence } } }),
      ]);
    } else {
      await db.insight.create({
        data: { courseId, conceptId: candidate.conceptId, ...data, evidence: { create: evidence } },
      });
    }
    kept.add(candidate.conceptId);
    written += 1;
  }
  // A proposal the responses no longer support is withdrawn.
  const stale = [...proposed.entries()].filter(([conceptId]) => !kept.has(conceptId));
  if (stale.length > 0) {
    await db.insight.deleteMany({ where: { id: { in: stale.map(([, id]) => id) } } });
  }
  if (written === 0) {
    return {
      ok: false,
      error:
        candidates.length === 0
          ? "No recurring gap found: a concept needs answers from at least five students, three of them incorrect."
          : "No new proposals: every recurring gap found was already reviewed.",
    };
  }
  return {
    ok: true,
    message: `${written} proposed insight${written === 1 ? "" : "s"} to review below.`,
  };
}

export type InsightView = {
  id: string;
  conceptId: string;
  conceptName: string;
  title: string;
  detail: string;
  affected: number;
  answered: number;
  status: "PROPOSED" | "ACCEPTED" | "DISMISSED";
  note: string;
  reviewedBy: string | null;
  updatedAt: Date;
  /** FR-038: the excerpts with the question each one answers. */
  evidence: { excerpt: string; questionId: string | null; questionPrompt: string | null }[];
  /** FR-061: share of students Weak on the concept in each assessment, oldest first. */
  trend: { assessmentId: string; title: string; at: Date; students: number; percentWeak: number | null }[];
};

export async function listInsights(courseId: string): Promise<InsightView[]> {
  const [insights, assessments] = await Promise.all([
    db.insight.findMany({
      where: { courseId },
      orderBy: [{ status: "asc" }, { affected: "desc" }],
      select: {
        id: true,
        conceptId: true,
        title: true,
        detail: true,
        affected: true,
        answered: true,
        status: true,
        note: true,
        updatedAt: true,
        concept: { select: { name: true } },
        reviewedBy: { select: { name: true } },
        evidence: {
          orderBy: { position: "asc" },
          select: { excerpt: true, questionId: true, question: { select: { prompt: true } } },
        },
      },
    }),
    db.assessment.findMany({
      where: { courseId, questions: { some: { scores: { some: {} } } } },
      orderBy: { scheduledAt: "asc" },
      select: {
        id: true,
        title: true,
        scheduledAt: true,
        questions: {
          select: {
            id: true,
            maxPoints: true,
            conceptId: true,
            scores: { select: { studentId: true, points: true } },
          },
        },
      },
    }),
  ]);
  const perAssessment = assessments.map((a) => ({
    assessmentId: a.id,
    title: a.title,
    at: a.scheduledAt,
    stats: assessmentConceptStats(
      a.questions,
      a.questions.flatMap((q) =>
        q.scores.map((s) => ({ questionId: q.id, studentId: s.studentId, points: s.points }))
      )
    ),
  }));
  return insights.map((insight) => ({
    id: insight.id,
    conceptId: insight.conceptId,
    conceptName: insight.concept.name,
    title: insight.title,
    detail: insight.detail,
    affected: insight.affected,
    answered: insight.answered,
    status: insight.status,
    note: insight.note,
    reviewedBy: insight.reviewedBy?.name ?? null,
    updatedAt: insight.updatedAt,
    evidence: insight.evidence.map((e) => ({
      excerpt: e.excerpt,
      questionId: e.questionId,
      questionPrompt: e.question?.prompt ?? null,
    })),
    trend: perAssessment.flatMap((a) => {
      const stat = a.stats.find((s) => s.conceptId === insight.conceptId);
      if (!stat) return [];
      return [
        {
          assessmentId: a.assessmentId,
          title: a.title,
          at: a.at,
          students: stat.students,
          percentWeak: stat.percentWeak,
        },
      ];
    }),
  }));
}

/** FR-037: accept or dismiss a proposal, or put a reviewed one back to "proposed". */
export async function reviewInsight(
  courseId: string,
  insightId: string,
  reviewerId: string,
  decision: "ACCEPTED" | "DISMISSED" | "PROPOSED"
): Promise<Result> {
  const { count } = await db.insight.updateMany({
    where: { id: insightId, courseId },
    data:
      decision === "PROPOSED"
        ? { status: "PROPOSED", reviewedById: null, reviewedAt: null }
        : { status: decision, reviewedById: reviewerId, reviewedAt: new Date() },
  });
  if (count === 0) return { ok: false, error: "Insight not found." };
  return {
    ok: true,
    message:
      decision === "ACCEPTED"
        ? "Insight accepted."
        : decision === "DISMISSED"
          ? "Insight dismissed."
          : "Insight is back in the list of proposals.",
  };
}

export const MAX_NOTE_LENGTH = 1000;

/** FR-037: the instructor's own note on an insight. */
export async function annotateInsight(
  courseId: string,
  insightId: string,
  note: string
): Promise<Result> {
  const text = note.trim();
  if (text.length > MAX_NOTE_LENGTH) {
    return { ok: false, error: `Keep the note under ${MAX_NOTE_LENGTH} characters.` };
  }
  const { count } = await db.insight.updateMany({
    where: { id: insightId, courseId },
    data: { note: text },
  });
  if (count === 0) return { ok: false, error: "Insight not found." };
  return { ok: true, message: text === "" ? "Note removed." : "Note saved." };
}

export async function countProposedInsights(courseIds: string[]) {
  return db.insight.groupBy({
    by: ["courseId"],
    where: { courseId: { in: courseIds }, status: "PROPOSED" },
    _count: true,
    orderBy: { _count: { id: "desc" } },
  });
}

// ─── CSV export (FR-042) ────────────────────────────────────────────────────

const HIDDEN = "hidden (fewer than 5 students)";

/** FR-042: course-level concept and question statistics as CSV text. */
export async function courseStatsCsv(courseId: string, now: Date): Promise<string | null> {
  const course = await db.course.findUnique({
    where: { id: courseId },
    select: { code: true, title: true, term: true },
  });
  if (!course) return null;
  const overview = await getClassOverview(courseId);
  const show = (value: number | null) => (value === null ? HIDDEN : value);
  const rows: (string | number | null)[][] = [
    ["Schola course statistics", `${course.code} ${course.title}`, course.term],
    ["Exported", now.toISOString()],
    ["Students", overview.groupSize],
    [],
    ["Concept statistics (current mastery, all sections)"],
    ["Concept", "Emphasized", "Students", "Rated weak", "% rated weak"],
    ...overview.weak.map((row) => [
      row.conceptName,
      row.emphasized ? "yes" : "no",
      row.students,
      overview.hidden ? HIDDEN : row.weak,
      show(row.percentWeak),
    ]),
    [],
    ["Question statistics (practice and understanding checks, all sections)"],
    [
      "Question",
      "Concept",
      "Format",
      "Difficulty",
      "Students who answered",
      "% of students correct",
      "Mean attempts per student",
      "Most common incorrect answer",
      "Students who gave it",
    ],
    ...overview.questions.map((q) => [
      q.label,
      q.conceptName,
      q.format,
      q.difficulty,
      q.students,
      show(q.percentCorrect),
      show(q.meanAttempts),
      q.commonIncorrect[0]?.text ?? "",
      q.commonIncorrect[0]?.students ?? "",
    ]),
  ];
  return toCsv(rows);
}
