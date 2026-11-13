import { getAi } from "@/lib/ai";
import type { QuestionType } from "@/lib/assignments";
import { db } from "@/lib/db";
import {
  cleanCorrections,
  draftingProblem,
  gradeStage,
  sumPoints,
  type CorrectionInput,
  type GradeStage,
  type GradeStatus,
} from "@/lib/grading";

// Draft corrections and their review (WF-15: FR-049 – FR-053 · NFR-05, NFR-13).
// Every function works inside one course; callers must have checked that the
// instructor teaches it (NFR-08).
//
// A grade starts as a draft written by the AI from the approved rubric. The
// AI's points and comment are stored once and never changed; what the
// instructor decides is stored next to them (FR-053). Nothing in this file is
// read by student pages: a grade reaches a student only after it is approved
// and released (FR-054, NFR-17).

export type Result = { ok: true; message: string } | { ok: false; error: string };

const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? "" : "s"}`;

/** The assignment with what the AI needs to draft corrections. */
async function gradingContext(courseId: string, assignmentId: string) {
  const assignment = await db.assignment.findFirst({
    where: { id: assignmentId, courseId },
    select: {
      id: true,
      title: true,
      status: true,
      dueAt: true,
      rubricApprovedAt: true,
      questions: {
        orderBy: { position: "asc" },
        select: { id: true, type: true, prompt: true, maxPoints: true },
      },
      rubric: {
        orderBy: { position: "asc" },
        select: { name: true, description: true, weight: true },
      },
      concepts: {
        orderBy: { concept: { createdAt: "asc" } },
        select: { required: true, concept: { select: { name: true, description: true } } },
      },
    },
  });
  if (!assignment) return null;
  // The required concepts of the approved rubric; all linked concepts when none is marked.
  const required = assignment.concepts.filter((c) => c.required);
  const concepts = (required.length > 0 ? required : assignment.concepts).map((c) => c.concept);
  return { ...assignment, concepts };
}

/**
 * FR-049: drafts a correction and an AI score for every submitted submission
 * that has none yet. With `redraft`, unapproved drafts are made again (for
 * example after the rubric changed); approved corrections are never touched.
 */
export async function draftGrades(
  courseId: string,
  assignmentId: string,
  options: { redraft?: boolean } = {},
  now = new Date()
): Promise<Result & { drafted?: number }> {
  const assignment = await gradingContext(courseId, assignmentId);
  if (!assignment) return { ok: false, error: "Assignment not found." };
  const problem = draftingProblem(assignment, now);
  if (problem) return { ok: false, error: problem };

  const submissions = await db.submission.findMany({
    where: { assignmentId, submittedAt: { not: null } },
    select: {
      id: true,
      answers: { select: { questionId: true, text: true } },
      grade: { select: { id: true, status: true } },
    },
  });
  const targets = submissions.filter(
    (s) => s.grade === null || (options.redraft === true && s.grade.status === "DRAFT")
  );
  if (targets.length === 0) {
    return {
      ok: true,
      message:
        submissions.length === 0
          ? "No student submitted this assignment, so there is nothing to correct."
          : "Every submission already has a correction.",
      drafted: 0,
    };
  }

  const ai = getAi();
  const started = Date.now();
  for (const submission of targets) {
    const items = await Promise.all(
      assignment.questions.map(async (question) => {
        const draft = await ai.draftCorrection({
          question: {
            type: question.type,
            prompt: question.prompt,
            maxPoints: question.maxPoints,
          },
          answer: submission.answers.find((a) => a.questionId === question.id)?.text ?? "",
          criteria: assignment.rubric,
          concepts: assignment.concepts,
        });
        return {
          questionId: question.id,
          aiPoints: draft.points,
          aiComment: draft.comment,
          rationale: draft.rationale,
          excerpt: draft.excerpt,
          // FR-063: draft feedback for the student about the same passage (the excerpt above).
          ...(draft.feedback
            ? {
                feedback: {
                  create: {
                    category: draft.feedback.category,
                    aiText: draft.feedback.text,
                  },
                },
              }
            : {}),
        };
      })
    );
    // One write per submission: a draft is complete or absent, never half-made.
    // Replacing a draft correction replaces its feedback with it.
    await db.$transaction([
      db.grade.deleteMany({ where: { submissionId: submission.id, status: "DRAFT" } }),
      db.grade.create({
        data: { submissionId: submission.id, generatedAt: now, items: { create: items } },
      }),
    ]);
  }
  const seconds = Math.max(1, Math.round((Date.now() - started) / 1000));
  return {
    ok: true,
    message: `${plural(targets.length, "draft correction")} made in about ${plural(seconds, "second")}. Review and approve each one; students see nothing until you release the grades.`,
    drafted: targets.length,
  };
}

export type GradingRow = {
  id: string;
  title: string;
  courseCode: string;
  sectionName: string;
  dueAt: Date;
  closed: boolean;
  rubricApproved: boolean;
  submitted: number;
  /** Submissions with a correction (draft or approved). */
  corrected: number;
  /** Approved by the instructor, released or not. */
  approved: number;
  /** Released to the students (FR-055). */
  released: number;
  /** Individual feedback drafts waiting for the instructor (FR-064). */
  feedbackDrafts: number;
};

/** The published assignments of the given courses with how far their grading is. */
export async function gradingOverview(courseIds: string[], now = new Date()): Promise<GradingRow[]> {
  const rows = await db.assignment.findMany({
    where: { courseId: { in: courseIds }, status: "PUBLISHED", dueAt: { not: null } },
    orderBy: { dueAt: "desc" },
    select: {
      id: true,
      title: true,
      dueAt: true,
      rubricApprovedAt: true,
      course: { select: { code: true } },
      section: { select: { name: true } },
      submissions: {
        where: { submittedAt: { not: null } },
        select: {
          grade: {
            select: {
              status: true,
              releasedAt: true,
              items: { select: { feedback: { select: { status: true } } } },
            },
          },
        },
      },
    },
  });
  return rows.map((row) => ({
    id: row.id,
    title: row.title,
    courseCode: row.course.code,
    sectionName: row.section.name,
    dueAt: row.dueAt!,
    closed: row.dueAt!.getTime() <= now.getTime(),
    rubricApproved: row.rubricApprovedAt !== null,
    submitted: row.submissions.length,
    corrected: row.submissions.filter((s) => s.grade !== null).length,
    approved: row.submissions.filter((s) => s.grade?.status === "APPROVED").length,
    released: row.submissions.filter((s) => gradeStage(s.grade) === "RELEASED").length,
    feedbackDrafts: row.submissions
      .flatMap((s) => s.grade?.items ?? [])
      .filter((item) => item.feedback?.status === "DRAFT").length,
  }));
}

/**
 * Everything the review screen shows for one assignment and one of its
 * submissions, or null when the instructor does not teach the course.
 */
export async function getGradingView(
  instructorId: string,
  assignmentId: string,
  submissionId?: string,
  now = new Date()
) {
  const assignment = await db.assignment.findFirst({
    where: { id: assignmentId, course: { instructors: { some: { userId: instructorId } } } },
    select: {
      id: true,
      title: true,
      status: true,
      dueAt: true,
      courseId: true,
      rubricApprovedAt: true,
      course: { select: { code: true } },
      section: { select: { name: true } },
      rubric: { orderBy: { position: "asc" }, select: { name: true, weight: true } },
      questions: {
        orderBy: { position: "asc" },
        select: { id: true, type: true, prompt: true, maxPoints: true },
      },
      submissions: {
        where: { submittedAt: { not: null } },
        orderBy: { student: { name: "asc" } },
        select: {
          id: true,
          submittedAt: true,
          student: { select: { name: true, email: true } },
          answers: { select: { questionId: true, text: true } },
          grade: {
            select: {
              status: true,
              generatedAt: true,
              releasedAt: true,
              approvedAt: true,
              approvedBy: { select: { name: true } },
              items: { include: { feedback: { select: { status: true } } } },
            },
          },
        },
      },
    },
  });
  if (!assignment) return null;

  const maxPoints = sumPoints(assignment.questions.map((q) => q.maxPoints));
  const submissions = assignment.submissions.map((s) => ({
    id: s.id,
    studentName: s.student.name,
    status: (s.grade?.status ?? null) as GradeStatus | null,
    stage: gradeStage(s.grade),
    aiScore: s.grade ? sumPoints(s.grade.items.map((i) => i.aiPoints)) : null,
    /** The instructor's score; equals the AI score until it is revised. */
    finalScore: s.grade ? sumPoints(s.grade.items.map((i) => i.finalPoints ?? i.aiPoints)) : null,
  }));

  // Opens the submission asked for, otherwise the first that still needs a decision.
  const chosen =
    assignment.submissions.find((s) => s.id === submissionId) ??
    assignment.submissions.find((s) => s.grade?.status === "DRAFT") ??
    assignment.submissions[0] ??
    null;
  /** Everything the review shows for one submission (also one page of the review book). */
  const detail = (chosen: (typeof assignment.submissions)[number]) => ({
    id: chosen.id,
    position: assignment.submissions.indexOf(chosen) + 1,
    studentName: chosen.student.name,
    studentEmail: chosen.student.email,
    submittedAt: chosen.submittedAt!,
    status: (chosen.grade?.status ?? null) as GradeStatus | null,
    stage: gradeStage(chosen.grade),
    /** When the grade was released to the student; from then on it is final. */
    releasedAt: chosen.grade?.releasedAt ?? null,
    approvedAt: chosen.grade?.approvedAt ?? null,
    approvedBy: chosen.grade?.approvedBy?.name ?? null,
    aiScore: chosen.grade ? sumPoints(chosen.grade.items.map((i) => i.aiPoints)) : null,
    finalScore: chosen.grade
      ? sumPoints(chosen.grade.items.map((i) => i.finalPoints ?? i.aiPoints))
      : null,
    items: assignment.questions.map((question, index) => {
      const item = chosen.grade?.items.find((i) => i.questionId === question.id) ?? null;
      return {
        questionId: question.id,
        number: index + 1,
        type: question.type as QuestionType,
        prompt: question.prompt,
        maxPoints: question.maxPoints,
        answer: chosen.answers.find((a) => a.questionId === question.id)?.text ?? "",
        correction: item && {
          aiPoints: item.aiPoints,
          aiComment: item.aiComment,
          rationale: item.rationale,
          excerpt: item.excerpt,
          finalPoints: item.finalPoints,
          finalComment: item.finalComment,
          summary: item.summary,
        },
      };
    }),
  });
  const selected = chosen && detail(chosen);

  const drafts = assignment.submissions.flatMap((s) =>
    s.grade?.status === "DRAFT" ? [s.grade.generatedAt] : []
  );
  const feedback = assignment.submissions.flatMap((s) =>
    (s.grade?.items ?? []).flatMap((item) => (item.feedback ? [item.feedback.status] : []))
  );
  return {
    assignment: {
      id: assignment.id,
      title: assignment.title,
      courseId: assignment.courseId,
      courseCode: assignment.course.code,
      sectionName: assignment.section.name,
      dueAt: assignment.dueAt,
      maxPoints,
      rubric: assignment.rubric,
    },
    /** Why drafts cannot be made yet (open, no rubric …), or null. */
    blocked: draftingProblem(assignment, now),
    submissions,
    /** Every submission in full, in list order: the pages of the review book. */
    pages: assignment.submissions.map(detail),
    counts: {
      submitted: submissions.length,
      uncorrected: submissions.filter((s) => s.status === null).length,
      drafts: submissions.filter((s) => s.status === "DRAFT").length,
      approved: submissions.filter((s) => s.status === "APPROVED").length,
    },
    /** FR-055: approved corrections waiting for release, and those already released. */
    release: {
      ready: submissions.filter((s) => s.stage === "APPROVED").length,
      released: submissions.filter((s) => s.stage === "RELEASED").length,
    },
    /** FR-063: the individual feedback drafted with the corrections (reviewed on WF-19). */
    feedback: {
      total: feedback.length,
      drafts: feedback.filter((status) => status === "DRAFT").length,
    },
    /** True when the rubric was approved again after some drafts were made. */
    rubricChanged:
      assignment.rubricApprovedAt !== null &&
      drafts.some((generatedAt) => generatedAt.getTime() < assignment.rubricApprovedAt!.getTime()),
    selected,
  };
}

export type GradingView = NonNullable<Awaited<ReturnType<typeof getGradingView>>>;

/** The grade of a submission of this course's assignment, with what a change needs to know. */
async function findGrade(courseId: string, assignmentId: string, submissionId: string) {
  return db.grade.findFirst({
    where: { submissionId, submission: { assignmentId, assignment: { courseId } } },
    select: {
      id: true,
      status: true,
      submission: {
        select: {
          student: { select: { name: true } },
          answers: { select: { questionId: true, text: true } },
          assignment: {
            select: {
              questions: {
                orderBy: { position: "asc" },
                select: { id: true, type: true, prompt: true, maxPoints: true },
              },
            },
          },
        },
      },
    },
  });
}

/**
 * FR-052, FR-053, NFR-13: stores the instructor's revised points and comments
 * next to the AI's, and approves the correction when asked. The AI's own
 * points and comment are not touched.
 */
export async function saveCorrection(
  courseId: string,
  assignmentId: string,
  submissionId: string,
  instructorId: string,
  inputs: CorrectionInput[],
  options: { approve: boolean }
): Promise<Result> {
  const grade = await findGrade(courseId, assignmentId, submissionId);
  if (!grade) return { ok: false, error: "There is no draft correction for this submission yet." };
  if (grade.status === "APPROVED") {
    return { ok: false, error: "This correction is approved. Reopen it to change it." };
  }
  const cleaned = cleanCorrections(inputs, grade.submission.assignment.questions);
  if (!cleaned.ok) return cleaned;

  await db.$transaction([
    ...cleaned.corrections.map((correction) =>
      db.gradeItem.update({
        where: { gradeId_questionId: { gradeId: grade.id, questionId: correction.questionId } },
        data: { finalPoints: correction.points, finalComment: correction.comment },
      })
    ),
    ...(options.approve
      ? [
          db.grade.update({
            where: { id: grade.id },
            data: { status: "APPROVED", approvedAt: new Date(), approvedById: instructorId },
          }),
        ]
      : []),
  ]);
  const total = sumPoints(cleaned.corrections.map((c) => c.points));
  const name = grade.submission.student.name;
  return {
    ok: true,
    message: options.approve
      ? `Correction approved for ${name}: ${total} points. It is not visible to the student until you release the grades.`
      : `Changes saved for ${name}. The correction is still a draft.`,
  };
}

/** Takes an approved correction back to draft so it can be changed. */
export async function reopenCorrection(
  courseId: string,
  assignmentId: string,
  submissionId: string
): Promise<Result> {
  const mine = { submissionId, submission: { assignmentId, assignment: { courseId } } };
  // One conditional write: a correction released in the meantime is not touched.
  const { count } = await db.grade.updateMany({
    where: { ...mine, status: "APPROVED", releasedAt: null },
    data: { status: "DRAFT", approvedAt: null, approvedById: null },
  });
  if (count === 0) {
    const grade = await db.grade.findFirst({
      where: mine,
      select: { status: true, releasedAt: true },
    });
    return {
      ok: false,
      error:
        gradeStage(grade) === "RELEASED"
          ? "This grade is released to the student and can no longer be changed."
          : "Only an approved correction can be reopened.",
    };
  }
  return { ok: true, message: "Correction reopened. It is a draft again." };
}

// ─── Release (WF-16: FR-054, FR-055 · NFR-17) ───────────────────────────────

/**
 * FR-055: releases the approved corrections of one assignment to their
 * students. Drafts stay private (FR-054, NFR-17): the write only matches
 * approved corrections, and the database refuses a release time on anything
 * else. A released grade is final.
 */
export async function releaseGrades(
  courseId: string,
  assignmentId: string,
  instructorId: string,
  now = new Date()
): Promise<Result & { released?: number; feedbackReleased?: number }> {
  const assignment = await db.assignment.findFirst({
    where: { id: assignmentId, courseId },
    select: { title: true },
  });
  if (!assignment) return { ok: false, error: "Assignment not found." };

  const ofAssignment = { submission: { assignmentId, assignment: { courseId } } };
  // One transaction: the approved grades first, then the approved feedback of
  // grades that are released (now or earlier). Feedback never goes out ahead
  // of its grade, and unapproved feedback is not matched at all (FR-054).
  const [grades, feedback] = await db.$transaction([
    db.grade.updateMany({
      where: { ...ofAssignment, status: "APPROVED", releasedAt: null },
      data: { releasedAt: now, releasedById: instructorId },
    }),
    db.feedback.updateMany({
      where: {
        status: "APPROVED",
        releasedAt: null,
        item: { grade: { ...ofAssignment, status: "APPROVED", releasedAt: { not: null } } },
      },
      data: { releasedAt: now },
    }),
  ]);
  const count = grades.count;
  if (count === 0 && feedback.count === 0) {
    return {
      ok: false,
      error: "No approved correction or feedback is waiting for release. Approve one first.",
    };
  }
  const [drafts, feedbackDrafts] = await Promise.all([
    db.grade.count({ where: { ...ofAssignment, status: "DRAFT" } }),
    db.feedback.count({ where: { status: "DRAFT", item: { grade: ofAssignment } } }),
  ]);
  const parts = [
    count > 0
      ? `${plural(count, "approved grade")} of “${assignment.title}” released to ${count === 1 ? "the student" : "the students"}.`
      : "",
    feedback.count > 0 ? `${plural(feedback.count, "approved feedback item")} released.` : "",
    drafts > 0 ? `${plural(drafts, "draft")} ${drafts === 1 ? "remains" : "remain"} private.` : "",
    feedbackDrafts > 0
      ? `${plural(feedbackDrafts, "feedback draft")} ${feedbackDrafts === 1 ? "remains" : "remain"} private.`
      : "",
  ];
  return {
    ok: true,
    message: parts.filter(Boolean).join(" "),
    released: count,
    feedbackReleased: feedback.count,
  };
}

/** The WF-16 screen: how far the grading of one assignment is, and what a release would publish. */
export async function getReleaseView(instructorId: string, assignmentId: string) {
  const assignment = await db.assignment.findFirst({
    where: { id: assignmentId, course: { instructors: { some: { userId: instructorId } } } },
    select: {
      id: true,
      title: true,
      courseId: true,
      course: { select: { code: true } },
      section: { select: { name: true } },
      questions: { select: { maxPoints: true } },
      submissions: {
        where: { submittedAt: { not: null } },
        orderBy: { student: { name: "asc" } },
        select: {
          student: { select: { name: true } },
          grade: {
            select: {
              status: true,
              releasedAt: true,
              items: {
                select: {
                  finalPoints: true,
                  aiPoints: true,
                  feedback: { select: { status: true, releasedAt: true } },
                },
              },
            },
          },
        },
      },
    },
  });
  if (!assignment) return null;
  // Feedback items with the stage of their own approval and of their grade.
  const feedback = assignment.submissions.flatMap((s) =>
    (s.grade?.items ?? []).flatMap((item) =>
      item.feedback ? [{ stage: gradeStage(item.feedback), grade: gradeStage(s.grade) }] : []
    )
  );
  const rows = assignment.submissions.map((s) => ({
    studentName: s.student.name,
    stage: gradeStage(s.grade),
    finalScore: s.grade ? sumPoints(s.grade.items.map((i) => i.finalPoints ?? i.aiPoints)) : null,
    releasedAt: s.grade?.releasedAt ?? null,
  }));
  const count = (...stages: GradeStage[]) => rows.filter((r) => stages.includes(r.stage)).length;
  const releasedTimes = rows.flatMap((r) => (r.releasedAt ? [r.releasedAt.getTime()] : []));
  return {
    assignment: {
      id: assignment.id,
      title: assignment.title,
      courseId: assignment.courseId,
      courseCode: assignment.course.code,
      sectionName: assignment.section.name,
      maxPoints: sumPoints(assignment.questions.map((q) => q.maxPoints)),
    },
    counts: {
      received: rows.length,
      drafted: count("DRAFT", "APPROVED", "RELEASED"),
      approved: count("APPROVED", "RELEASED"),
      /** Not approved yet: drafts and submissions without a draft. They stay private. */
      awaiting: count("NONE", "DRAFT"),
      drafts: count("DRAFT"),
      undrafted: count("NONE"),
      /** Approved and not yet released: what "Release approved items" publishes. */
      ready: count("APPROVED"),
      released: count("RELEASED"),
    },
    /** FR-063 / FR-064: the individual feedback items of this assignment. */
    feedback: {
      drafts: feedback.filter((f) => f.stage === "DRAFT").length,
      /** Approved and released with the next release: their grade is approved too. */
      ready: feedback.filter((f) => f.stage === "APPROVED" && f.grade !== "DRAFT").length,
      /** Approved, but their grade is still a draft: they wait for it. */
      waiting: feedback.filter((f) => f.stage === "APPROVED" && f.grade === "DRAFT").length,
      released: feedback.filter((f) => f.stage === "RELEASED").length,
    },
    /** The corrections a release would publish now, with the instructor's final score. */
    ready: rows.filter((r) => r.stage === "APPROVED"),
    lastReleasedAt: releasedTimes.length > 0 ? new Date(Math.max(...releasedTimes)) : null,
  };
}

export type ReleaseView = NonNullable<Awaited<ReturnType<typeof getReleaseView>>>;

/** Approved corrections not yet released, for the dashboard's review queue. */
export async function countGradesToRelease(courseIds: string[]): Promise<number> {
  return db.grade.count({
    where: {
      status: "APPROVED",
      releasedAt: null,
      submission: { assignment: { courseId: { in: courseIds } } },
    },
  });
}

/** FR-051: makes and keeps a concise summary of one student answer. */
export async function summarizeAnswer(
  courseId: string,
  assignmentId: string,
  submissionId: string,
  questionId: string
): Promise<Result> {
  const [grade, context] = await Promise.all([
    findGrade(courseId, assignmentId, submissionId),
    gradingContext(courseId, assignmentId),
  ]);
  const question = grade?.submission.assignment.questions.find((q) => q.id === questionId);
  if (!grade || !context || !question) {
    return { ok: false, error: "There is no draft correction for this answer yet." };
  }
  const summary = await getAi().summarizeAnswer({
    question: { type: question.type, prompt: question.prompt, maxPoints: question.maxPoints },
    answer: grade.submission.answers.find((a) => a.questionId === questionId)?.text ?? "",
    concepts: context.concepts,
  });
  await db.gradeItem.update({
    where: { gradeId_questionId: { gradeId: grade.id, questionId } },
    data: { summary },
  });
  return { ok: true, message: "Summary added below the answer." };
}

/** Draft corrections waiting for the instructor, for the dashboard's review queue. */
export async function countDraftGrades(courseIds: string[]): Promise<number> {
  return db.grade.count({
    where: { status: "DRAFT", submission: { assignment: { courseId: { in: courseIds } } } },
  });
}
