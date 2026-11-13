import type { QuestionType } from "@/lib/assignments";
import { db } from "@/lib/db";
import { cleanFeedback, groupFeedback } from "@/lib/feedback";
import { gradeStage, type GradeStage } from "@/lib/grading";

// Student-specific feedback and its review (WF-19: FR-063, FR-064 · NFR-08).
// A feedback item is drafted by the AI together with a correction, for the
// answer passage that cost the most. The AI's text is stored once and never
// changed; what the instructor writes or approves is stored next to it.
// Nothing here is read by student pages: feedback reaches a student only once
// it is approved and released with the grades (FR-054, FR-055).

export type Result = { ok: true; message: string } | { ok: false; error: string };

type Stage = Exclude<GradeStage, "NONE">;

/**
 * Everything the WF-19 screen shows for one assignment, or null when the
 * instructor does not teach the course. `category` narrows the queue to one
 * kind of issue; `open` is "<submissionId>.<questionId>" of the item to show.
 */
export async function getFeedbackQueue(
  instructorId: string,
  assignmentId: string,
  options: { category?: string; open?: string } = {}
) {
  const assignment = await db.assignment.findFirst({
    where: { id: assignmentId, course: { instructors: { some: { userId: instructorId } } } },
    select: {
      id: true,
      title: true,
      courseId: true,
      course: { select: { code: true } },
      section: { select: { name: true } },
      questions: {
        orderBy: { position: "asc" },
        select: { id: true, type: true, prompt: true },
      },
      submissions: {
        where: { submittedAt: { not: null } },
        orderBy: { student: { name: "asc" } },
        select: {
          id: true,
          student: { select: { name: true } },
          answers: { select: { questionId: true, text: true } },
          grade: {
            select: {
              status: true,
              releasedAt: true,
              items: {
                select: {
                  questionId: true,
                  rationale: true,
                  feedback: {
                    select: {
                      category: true,
                      excerpt: true,
                      aiText: true,
                      finalText: true,
                      status: true,
                      approvedAt: true,
                      releasedAt: true,
                      approvedBy: { select: { name: true } },
                    },
                  },
                },
              },
            },
          },
        },
      },
    },
  });
  if (!assignment) return null;

  // Every feedback item of the assignment: by student name, then by question.
  const all = assignment.submissions.flatMap((submission) =>
    assignment.questions.flatMap((question, index) => {
      const item = submission.grade?.items.find((i) => i.questionId === question.id);
      const feedback = item?.feedback;
      if (!item || !feedback) return [];
      return [
        {
          key: `${submission.id}.${question.id}`,
          submissionId: submission.id,
          questionId: question.id,
          studentName: submission.student.name,
          questionNumber: index + 1,
          questionType: question.type as QuestionType,
          prompt: question.prompt,
          answer: submission.answers.find((a) => a.questionId === question.id)?.text ?? "",
          category: feedback.category,
          /** FR-063: the line or passage of the answer the feedback is about. */
          excerpt: feedback.excerpt,
          /** Why the AI picked this passage, for the instructor. */
          rationale: item.rationale,
          aiText: feedback.aiText,
          /** The instructor's text; equals the AI draft until it is edited. */
          text: feedback.finalText ?? feedback.aiText,
          edited: feedback.finalText !== null && feedback.finalText !== feedback.aiText,
          stage: gradeStage(feedback) as Stage,
          approvedAt: feedback.approvedAt,
          approvedBy: feedback.approvedBy?.name ?? null,
          releasedAt: feedback.releasedAt,
          /** The stage of the correction the feedback belongs to. */
          gradeStage: gradeStage(submission.grade) as Stage,
        },
      ];
    })
  );

  const groups = groupFeedback(all.map((i) => ({ category: i.category, draft: i.stage === "DRAFT" })));
  const category = groups.some((g) => g.category === options.category) ? options.category! : null;
  const items = category ? all.filter((i) => i.category === category) : all;
  // Opens the item asked for, otherwise the first that still needs a decision.
  const selected =
    items.find((i) => i.key === options.open) ?? items.find((i) => i.stage === "DRAFT") ?? items[0] ?? null;

  return {
    assignment: {
      id: assignment.id,
      title: assignment.title,
      courseId: assignment.courseId,
      courseCode: assignment.course.code,
      sectionName: assignment.section.name,
      submissions: assignment.submissions.length,
      /** "Programming" when the assignment has a code question, as in the wireframe. */
      kind: assignment.questions.some((q) => q.type === "CODE") ? "Programming" : "Written work",
    },
    counts: {
      total: all.length,
      drafts: all.filter((i) => i.stage === "DRAFT").length,
      approved: all.filter((i) => i.stage === "APPROVED").length,
      released: all.filter((i) => i.stage === "RELEASED").length,
    },
    groups,
    category,
    items: items.map((i) => ({
      key: i.key,
      studentName: i.studentName,
      questionNumber: i.questionNumber,
      category: i.category,
      stage: i.stage,
    })),
    selected: selected && { ...selected, position: items.indexOf(selected) + 1 },
  };
}

export type FeedbackQueue = NonNullable<Awaited<ReturnType<typeof getFeedbackQueue>>>;

/** The feedback of one answer of this course's assignment, or null. */
async function findFeedback(
  courseId: string,
  assignmentId: string,
  submissionId: string,
  questionId: string
) {
  return db.feedback.findFirst({
    where: {
      questionId,
      item: { grade: { submissionId, submission: { assignmentId, assignment: { courseId } } } },
    },
    select: {
      gradeId: true,
      questionId: true,
      status: true,
      releasedAt: true,
      item: {
        select: { grade: { select: { submission: { select: { student: { select: { name: true } } } } } } },
      },
    },
  });
}

/**
 * FR-064: stores the instructor's version of the feedback next to the AI
 * draft, and approves it when asked. Only a draft can be changed.
 */
export async function saveFeedback(
  courseId: string,
  assignmentId: string,
  submissionId: string,
  questionId: string,
  instructorId: string,
  text: string,
  options: { approve: boolean }
): Promise<Result> {
  const feedback = await findFeedback(courseId, assignmentId, submissionId, questionId);
  if (!feedback) return { ok: false, error: "There is no feedback draft for this answer." };
  if (feedback.status === "APPROVED") {
    return {
      ok: false,
      error: feedback.releasedAt
        ? "This feedback is released to the student and can no longer be changed."
        : "This feedback is approved. Reopen it to change it.",
    };
  }
  const cleaned = cleanFeedback(text);
  if (!cleaned.ok) return cleaned;

  // One conditional write: the text and, when asked, the approval arrive together.
  const { count } = await db.feedback.updateMany({
    where: { gradeId: feedback.gradeId, questionId: feedback.questionId, status: "DRAFT" },
    data: {
      finalText: cleaned.text,
      ...(options.approve
        ? { status: "APPROVED" as const, approvedAt: new Date(), approvedById: instructorId }
        : {}),
    },
  });
  if (count === 0) return { ok: false, error: "This feedback was approved in the meantime." };
  const name = feedback.item.grade.submission.student.name;
  return {
    ok: true,
    message: options.approve
      ? `Feedback approved for ${name}. It reaches the student when you release the grades.`
      : `Feedback draft saved for ${name}. It is not approved yet.`,
  };
}

/** Takes approved feedback back to draft so it can be changed. Not once it is released. */
export async function reopenFeedback(
  courseId: string,
  assignmentId: string,
  submissionId: string,
  questionId: string
): Promise<Result> {
  const feedback = await findFeedback(courseId, assignmentId, submissionId, questionId);
  if (!feedback) return { ok: false, error: "There is no feedback for this answer." };
  const { count } = await db.feedback.updateMany({
    where: {
      gradeId: feedback.gradeId,
      questionId: feedback.questionId,
      status: "APPROVED",
      releasedAt: null,
    },
    data: { status: "DRAFT", approvedAt: null, approvedById: null },
  });
  if (count === 0) {
    return {
      ok: false,
      error: feedback.releasedAt
        ? "This feedback is released to the student and can no longer be changed."
        : "Only approved feedback can be reopened.",
    };
  }
  return { ok: true, message: "Feedback reopened. It is a draft again." };
}

/** Feedback drafts waiting for the instructor, for the dashboard's review queue. */
export async function countFeedbackDrafts(courseIds: string[]): Promise<number> {
  return db.feedback.count({
    where: {
      status: "DRAFT",
      item: { grade: { submission: { assignment: { courseId: { in: courseIds } } } } },
    },
  });
}
