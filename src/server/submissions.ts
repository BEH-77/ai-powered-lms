import { getAi } from "@/lib/ai";
import { MAX_HELP_MESSAGE } from "@/lib/ai/guidance";
import type { Guidance } from "@/lib/ai/types";
import { totalPoints, type QuestionType } from "@/lib/assignments";
import { db } from "@/lib/db";
import { sumPoints, visibleToStudent } from "@/lib/grading";
import { displayTitle } from "@/lib/materials";
import {
  answersProblem,
  isOpen,
  studentAssignmentState,
  type AnswerInput,
  type StudentAssignmentState,
} from "@/lib/submissions";
import { enrolledSections } from "@/server/access";

// A student's assignments and submissions (WF-18: FR-048, FR-062, and FR-022 /
// FR-024 on graded work). A student only ever reaches PUBLISHED assignments
// of a section they are enrolled in, and only their own submission (NFR-07).
// A grade is read here only once it is approved and released, and then only
// the instructor's final score and comment — never the AI's draft values
// (FR-054, NFR-17).

/** The only columns of a correction a student page may read. */
const STUDENT_GRADE = {
  status: true,
  releasedAt: true,
  items: {
    select: {
      questionId: true,
      finalPoints: true,
      finalComment: true,
      // FR-063 / FR-064: the passage (a part of the student's own answer) and the text the
      // instructor approved — never the AI's draft text, score or rationale.
      excerpt: true,
      feedback: { select: { status: true, releasedAt: true, finalText: true } },
    },
  },
} as const;

export type Result<T = object> = ({ ok: true; message: string } & T) | { ok: false; error: string };

async function sectionIdsOf(studentId: string): Promise<string[]> {
  return (await enrolledSections(studentId)).map((s) => s.sectionId);
}

/**
 * FR-054: the grade as a student may see it — null unless an instructor
 * approved and released it. Every student page goes through this function.
 */
function releasedGrade(
  grade:
    | {
        status: "DRAFT" | "APPROVED";
        releasedAt: Date | null;
        items: {
          questionId: string;
          finalPoints: number | null;
          finalComment: string | null;
          excerpt: string;
          feedback: {
            status: "DRAFT" | "APPROVED";
            releasedAt: Date | null;
            finalText: string | null;
          } | null;
        }[];
      }
    | null
    | undefined
) {
  if (!grade || !visibleToStudent(grade)) return null;
  return {
    releasedAt: grade.releasedAt!,
    score: sumPoints(grade.items.map((item) => item.finalPoints)),
    items: grade.items.map((item) => ({
      questionId: item.questionId,
      points: item.finalPoints ?? 0,
      comment: item.finalComment ?? "",
      /**
       * Individual feedback on one passage of the answer: only once the
       * instructor approved it and it was released, and only their text.
       */
      feedback:
        item.feedback && visibleToStudent(item.feedback) && item.feedback.finalText
          ? { passage: item.excerpt, text: item.feedback.finalText }
          : null,
    })),
  };
}

export type StudentAssignmentRow = {
  id: string;
  title: string;
  courseId: string;
  courseCode: string;
  courseTitle: string;
  dueAt: Date;
  state: StudentAssignmentState;
  submittedAt: Date | null;
  /** True when answers are saved but not submitted yet. */
  hasDraft: boolean;
  /** The released final score, or null while nothing is released. */
  score: number | null;
  releasedAt: Date | null;
  points: number;
};

/** The published assignments of the student's sections: open ones first, by deadline. */
export async function studentAssignments(
  studentId: string,
  now = new Date()
): Promise<StudentAssignmentRow[]> {
  const rows = await db.assignment.findMany({
    where: {
      status: "PUBLISHED",
      dueAt: { not: null },
      sectionId: { in: await sectionIdsOf(studentId) },
    },
    select: {
      id: true,
      title: true,
      dueAt: true,
      courseId: true,
      course: { select: { code: true, title: true } },
      questions: { select: { maxPoints: true } },
      submissions: {
        where: { studentId },
        select: { submittedAt: true, grade: { select: STUDENT_GRADE } },
      },
    },
  });
  const list = rows.map((row) => {
    const submission = row.submissions[0] ?? null;
    const submittedAt = submission?.submittedAt ?? null;
    const grade = releasedGrade(submission?.grade);
    return {
      id: row.id,
      title: row.title,
      courseId: row.courseId,
      courseCode: row.course.code,
      courseTitle: row.course.title,
      dueAt: row.dueAt!,
      state: studentAssignmentState({ dueAt: row.dueAt! }, submittedAt, now, grade !== null),
      submittedAt,
      hasDraft: submission !== null && submittedAt === null,
      score: grade?.score ?? null,
      releasedAt: grade?.releasedAt ?? null,
      points: totalPoints(row.questions),
    };
  });
  const open = (row: StudentAssignmentRow) => row.dueAt.getTime() > now.getTime();
  return list.sort((a, b) => {
    if (open(a) !== open(b)) return open(a) ? -1 : 1;
    // Open: the nearest deadline first. Closed: the most recent first.
    return open(a) ? a.dueAt.getTime() - b.dueAt.getTime() : b.dueAt.getTime() - a.dueAt.getTime();
  });
}

/** The assignment as the student may see it, or null. */
async function visibleAssignment(studentId: string, assignmentId: string) {
  return db.assignment.findFirst({
    where: {
      id: assignmentId,
      status: "PUBLISHED",
      dueAt: { not: null },
      sectionId: { in: await sectionIdsOf(studentId) },
    },
    select: {
      id: true,
      title: true,
      instructions: true,
      dueAt: true,
      courseId: true,
      course: { select: { code: true, title: true } },
      section: { select: { name: true } },
      questions: {
        orderBy: { position: "asc" },
        select: { id: true, type: true, prompt: true, maxPoints: true },
      },
      materials: {
        orderBy: { material: { fileName: "asc" } },
        select: { material: { select: { id: true, fileName: true } } },
      },
      concepts: {
        orderBy: { concept: { createdAt: "asc" } },
        select: { concept: { select: { name: true } } },
      },
    },
  });
}

/**
 * FR-062: one assignment with its instructions, due date and course
 * resources, the student's own saved answers, and the approved hints they
 * have asked for so far.
 */
export async function getStudentAssignment(
  studentId: string,
  assignmentId: string,
  now = new Date()
) {
  const assignment = await visibleAssignment(studentId, assignmentId);
  if (!assignment) return null;
  const questionIds = assignment.questions.map((q) => q.id);
  const [submission, uses, hints] = await Promise.all([
    db.submission.findUnique({
      where: { assignmentId_studentId: { assignmentId, studentId } },
      select: {
        submittedAt: true,
        updatedAt: true,
        answers: { select: { questionId: true, text: true } },
        grade: { select: STUDENT_GRADE },
      },
    }),
    db.hintUsage.findMany({
      where: { studentId, hint: { assignmentQuestionId: { in: questionIds }, status: "APPROVED" } },
      orderBy: { createdAt: "asc" },
      select: { hint: { select: { assignmentQuestionId: true, text: true } } },
    }),
    db.hint.groupBy({
      by: ["assignmentQuestionId"],
      where: { assignmentQuestionId: { in: questionIds }, status: "APPROVED" },
      _count: true,
    }),
  ]);
  const submittedAt = submission?.submittedAt ?? null;
  const dueAt = assignment.dueAt!;
  const grade = releasedGrade(submission?.grade);
  return {
    id: assignment.id,
    title: assignment.title,
    instructions: assignment.instructions,
    dueAt,
    open: isOpen(dueAt, now),
    state: studentAssignmentState({ dueAt }, submittedAt, now, grade !== null),
    /** FR-055: the released final score, or null while nothing is released. */
    grade: grade && { releasedAt: grade.releasedAt, score: grade.score },
    courseId: assignment.courseId,
    courseCode: assignment.course.code,
    courseTitle: assignment.course.title,
    sectionName: assignment.section.name,
    materials: assignment.materials.map((m) => m.material),
    concepts: assignment.concepts.map((c) => c.concept.name),
    points: totalPoints(assignment.questions),
    questions: assignment.questions.map((question) => {
      const shown = uses
        .filter((use) => use.hint.assignmentQuestionId === question.id)
        .map((use) => use.hint.text);
      const approved = hints.find((h) => h.assignmentQuestionId === question.id)?._count ?? 0;
      return {
        id: question.id,
        type: question.type as QuestionType,
        prompt: question.prompt,
        maxPoints: question.maxPoints,
        answer: submission?.answers.find((a) => a.questionId === question.id)?.text ?? "",
        /** The instructor's released score and comment for this answer, or null. */
        grade: grade?.items.find((item) => item.questionId === question.id) ?? null,
        /** Approved hints the student has asked for, in the order asked. */
        hints: shown,
        /** Approved hints not asked for yet. */
        hintsLeft: Math.max(0, approved - shown.length),
      };
    }),
    submittedAt,
    /** When answers were last saved (as a draft or by submitting). */
    savedAt: submission?.updatedAt ?? null,
  };
}

export type StudentAssignment = NonNullable<Awaited<ReturnType<typeof getStudentAssignment>>>;

/**
 * FR-048: saves the student's answers, and submits them when asked. Accepted
 * only before the deadline. After a submission, later saves before the
 * deadline replace the answers and the work stays submitted.
 */
export async function saveSubmission(
  studentId: string,
  assignmentId: string,
  answers: AnswerInput[],
  options: { submit: boolean },
  now = new Date()
): Promise<Result> {
  const assignment = await visibleAssignment(studentId, assignmentId);
  if (!assignment) return { ok: false, error: "Assignment not found." };
  if (!isOpen(assignment.dueAt, now)) {
    return { ok: false, error: "The deadline has passed. This assignment no longer accepts answers." };
  }
  const questionIds = assignment.questions.map((q) => q.id);
  const problem = answersProblem(answers, questionIds, options.submit);
  if (problem) return { ok: false, error: problem };

  await db.$transaction(async (tx) => {
    const submission = await tx.submission.upsert({
      where: { assignmentId_studentId: { assignmentId, studentId } },
      create: { assignmentId, studentId, submittedAt: options.submit ? now : null },
      update: options.submit ? { submittedAt: now, updatedAt: now } : { updatedAt: now },
      select: { id: true },
    });
    for (const answer of answers) {
      const key = { submissionId: submission.id, questionId: answer.questionId };
      await tx.submissionAnswer.upsert({
        where: { submissionId_questionId: key },
        create: { ...key, text: answer.text.trim() },
        update: { text: answer.text.trim() },
      });
    }
  });
  return {
    ok: true,
    message: options.submit
      ? `“${assignment.title}” is submitted. You can still change it until the deadline.`
      : "Your answers are saved. They are not submitted yet.",
  };
}

/**
 * FR-022: the next hint the instructor approved for this question, one at a
 * time. The use is recorded (it shows in the instructor's hint history).
 */
export async function requestAssignmentHint(
  studentId: string,
  assignmentId: string,
  questionId: string,
  now = new Date()
): Promise<Result<{ hint: string }>> {
  const assignment = await visibleAssignment(studentId, assignmentId);
  if (!assignment || !assignment.questions.some((q) => q.id === questionId)) {
    return { ok: false, error: "Assignment not found." };
  }
  if (!isOpen(assignment.dueAt, now)) {
    return { ok: false, error: "Hints are only available while the assignment is open." };
  }
  const used = await db.hintUsage.findMany({
    where: { studentId, hint: { assignmentQuestionId: questionId } },
    select: { hintId: true },
  });
  const next = await db.hint.findFirst({
    where: {
      assignmentQuestionId: questionId,
      status: "APPROVED",
      id: { notIn: used.map((use) => use.hintId) },
    },
    orderBy: { position: "asc" },
    select: { id: true, text: true },
  });
  if (!next) {
    return {
      ok: false,
      error:
        used.length > 0
          ? "You have seen every hint your instructor approved for this question."
          : "Your instructor has not approved a hint for this question. Ask Schola where to look instead.",
    };
  }
  await db.hintUsage.create({ data: { studentId, hintId: next.id } });
  return { ok: true, message: "Here is a hint your instructor approved.", hint: next.text };
}

/**
 * FR-024: "Ask Schola" on an active graded assignment. It gives guidance on
 * where to look and refuses to produce anything the student could hand in.
 */
export async function askAssignmentHelp(
  studentId: string,
  assignmentId: string,
  message: string,
  now = new Date()
): Promise<({ ok: true } & Guidance) | { ok: false; error: string }> {
  const text = message.trim();
  if (text.length === 0) return { ok: false, error: "Type a question first." };
  if (text.length > MAX_HELP_MESSAGE) {
    return { ok: false, error: `Keep your question under ${MAX_HELP_MESSAGE} characters.` };
  }
  const assignment = await visibleAssignment(studentId, assignmentId);
  if (!assignment) return { ok: false, error: "Assignment not found." };
  if (!isOpen(assignment.dueAt, now)) {
    return { ok: false, error: "This assignment is closed." };
  }
  const source = assignment.materials[0]?.material.fileName;
  const guidance = await getAi().guide({
    message: text,
    conceptName: assignment.concepts[0]?.concept.name ?? assignment.title,
    sourceLabel: source ? displayTitle(source) : null,
    graded: true,
  });
  return { ok: true, ...guidance };
}

/** Published assignments still open and not yet submitted, for "Coming up" on the dashboard. */
export async function openAssignmentsFor(studentId: string, sectionIds: string[], now: Date) {
  return db.assignment.findMany({
    where: {
      status: "PUBLISHED",
      sectionId: { in: sectionIds },
      dueAt: { gt: now },
      submissions: { none: { studentId, submittedAt: { not: null } } },
    },
    orderBy: { dueAt: "asc" },
    select: {
      id: true,
      title: true,
      courseId: true,
      dueAt: true,
      concepts: { select: { conceptId: true } },
    },
  });
}
