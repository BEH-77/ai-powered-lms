import { getAi } from "@/lib/ai";
import type { ProposedQuestion } from "@/lib/ai/types";
import { db } from "@/lib/db";
import { validateQuestionEdit, type QuestionEdit } from "@/lib/questions";
import type { ReviewStatus } from "@/generated/prisma/enums";

// AI-proposed practice questions and the instructor's review queue
// (FR-013, FR-014, FR-015). Everything is scoped to one course; callers
// check that the instructor teaches it (NFR-08).

export type Result = { ok: true; message: string } | { ok: false; error: string };

const questionSelect = {
  id: true,
  type: true,
  difficulty: true,
  prompt: true,
  modelAnswer: true,
  explanation: true,
  status: true,
  origin: true,
  sourcePage: true,
  reviewedAt: true,
  concept: { select: { id: true, name: true } },
  material: { select: { id: true, fileName: true } },
  options: { orderBy: { position: "asc" as const }, select: { id: true, text: true, isCorrect: true } },
  hints: { orderBy: { position: "asc" as const }, select: { id: true, text: true, status: true } },
} as const;

export async function listQuestions(courseId: string, status: ReviewStatus) {
  return db.question.findMany({
    where: { courseId, status },
    orderBy: [{ concept: { createdAt: "asc" } }, { difficulty: "asc" }, { createdAt: "asc" }],
    select: {
      id: true,
      type: true,
      difficulty: true,
      concept: { select: { name: true } },
    },
  });
}

export async function countQuestionsByStatus(courseId: string) {
  const rows = await db.question.groupBy({ by: ["status"], where: { courseId }, _count: true });
  const count = (status: ReviewStatus) => rows.find((r) => r.status === status)?._count ?? 0;
  return { PROPOSED: count("PROPOSED"), APPROVED: count("APPROVED"), REJECTED: count("REJECTED") };
}

export async function getQuestion(courseId: string, questionId: string) {
  return db.question.findFirst({ where: { id: questionId, courseId }, select: questionSelect });
}

/** Saves AI proposals for one concept as PROPOSED questions with PROPOSED hints. */
export async function saveProposals(
  courseId: string,
  conceptId: string,
  proposals: ProposedQuestion[]
): Promise<number> {
  const existing = new Set(
    (await db.question.findMany({ where: { conceptId }, select: { prompt: true } })).map(
      (q) => q.prompt
    )
  );
  let created = 0;
  for (const proposal of proposals) {
    if (existing.has(proposal.prompt)) continue;
    await db.question.create({
      data: {
        courseId,
        conceptId,
        type: proposal.type,
        difficulty: proposal.difficulty,
        prompt: proposal.prompt,
        modelAnswer: proposal.modelAnswer,
        explanation: proposal.explanation,
        materialId: proposal.source?.materialId ?? null,
        sourcePage: proposal.source?.page ?? null,
        origin: "AI",
        status: "PROPOSED",
        options: {
          create: proposal.options.map((option, position) => ({ ...option, position })),
        },
        hints: {
          create: proposal.hints.map((text, position) => ({ text, position, status: "PROPOSED" })),
        },
      },
    });
    created += 1;
  }
  return created;
}

/** FR-013: asks the AI for questions on one published concept of the course. */
export async function generateForConcept(courseId: string, conceptId: string): Promise<Result> {
  const concept = await db.concept.findFirst({
    where: { id: conceptId, courseId, status: "PUBLISHED" },
    select: {
      id: true,
      name: true,
      description: true,
      sources: {
        orderBy: { pageStart: "asc" },
        select: {
          materialId: true,
          pageStart: true,
          pageEnd: true,
          material: { select: { fileName: true } },
        },
      },
    },
  });
  if (!concept) return { ok: false, error: "Choose a published concept of this course." };
  const proposals = await getAi().generateQuestions({
    concept: { name: concept.name, description: concept.description },
    sources: concept.sources.map((s) => ({
      materialId: s.materialId,
      fileName: s.material.fileName,
      pageStart: s.pageStart,
      pageEnd: s.pageEnd,
    })),
  });
  const created = await saveProposals(courseId, concept.id, proposals);
  if (created === 0) {
    return { ok: false, error: `No new questions: "${concept.name}" already has these questions.` };
  }
  return {
    ok: true,
    message: `${created} question${created === 1 ? "" : "s"} proposed for "${concept.name}". Review them below.`,
  };
}

/**
 * FR-015: approve or reject a question. Approving also approves its hints;
 * rejecting withdraws them. A decision can be changed later.
 */
export async function reviewQuestion(
  courseId: string,
  questionId: string,
  reviewerId: string,
  decision: "APPROVED" | "REJECTED"
): Promise<Result> {
  const question = await db.question.findFirst({
    where: { id: questionId, courseId },
    select: { id: true, type: true, options: { select: { isCorrect: true } } },
  });
  if (!question) return { ok: false, error: "Question not found." };
  if (
    decision === "APPROVED" &&
    question.type === "MCQ" &&
    question.options.filter((o) => o.isCorrect).length !== 1
  ) {
    return { ok: false, error: "Mark exactly one option as correct before approving." };
  }
  await db.$transaction([
    db.question.update({
      where: { id: questionId },
      data: { status: decision, reviewedById: reviewerId, reviewedAt: new Date() },
    }),
    db.hint.updateMany({
      where: { questionId },
      data: { status: decision === "APPROVED" ? "APPROVED" : "PROPOSED" },
    }),
  ]);
  return {
    ok: true,
    message:
      decision === "APPROVED"
        ? "Question approved. Students can now get it in practice."
        : "Question rejected. Students will not see it.",
  };
}

/** FR-015: the instructor edits a question (and its options and hints). */
export async function updateQuestion(
  courseId: string,
  questionId: string,
  edit: QuestionEdit
): Promise<Result> {
  const question = await db.question.findFirst({
    where: { id: questionId, courseId },
    select: { id: true, type: true, status: true },
  });
  if (!question) return { ok: false, error: "Question not found." };
  const problem = validateQuestionEdit(question.type, edit);
  if (problem) return { ok: false, error: problem };

  const hints = edit.hints.map((hint) => hint.trim()).filter(Boolean);
  await db.$transaction(async (tx) => {
    await tx.question.update({
      where: { id: questionId },
      data: {
        prompt: edit.prompt.trim(),
        difficulty: edit.difficulty,
        modelAnswer:
          question.type === "MCQ"
            ? (edit.options.find((o) => o.isCorrect)?.text.trim() ?? "")
            : edit.modelAnswer.trim(),
        explanation: edit.explanation.trim(),
      },
    });
    if (question.type === "MCQ") {
      await tx.questionOption.deleteMany({ where: { questionId } });
      await tx.questionOption.createMany({
        data: edit.options.map((option, position) => ({
          questionId,
          position,
          text: option.text.trim(),
          isCorrect: option.isCorrect,
        })),
      });
    }
    await tx.hint.deleteMany({ where: { questionId } });
    await tx.hint.createMany({
      data: hints.map((text, position) => ({
        questionId,
        position,
        text,
        // Hints of an approved question stay approved: the instructor wrote them.
        status: question.status === "APPROVED" ? ("APPROVED" as const) : ("PROPOSED" as const),
      })),
    });
  });
  return { ok: true, message: "Question saved." };
}
