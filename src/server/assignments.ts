import {
  assignmentState,
  cleanQuestions,
  draftProblem,
  publishProblems,
  totalPoints,
  type AssignmentState,
  type QuestionInput,
  type QuestionType,
} from "@/lib/assignments";
import { dateTime } from "@/lib/dates";
import { db } from "@/lib/db";

// Assignments an instructor sets for a section (WF-13: FR-043, FR-044).
// Every function works inside one course; callers must have checked that the
// instructor teaches it (NFR-08). Students only ever get PUBLISHED assignments.

export type Result<T = object> = ({ ok: true; message: string } & T) | { ok: false; error: string };

export type AssignmentRow = {
  id: string;
  title: string;
  courseId: string;
  courseCode: string;
  sectionName: string;
  dueAt: Date | null;
  state: AssignmentState;
  questionCount: number;
  points: number;
};

/** The assignments of the given courses: drafts first, then by deadline, latest first. */
export async function listAssignments(courseIds: string[], now = new Date()): Promise<AssignmentRow[]> {
  const rows = await db.assignment.findMany({
    where: { courseId: { in: courseIds } },
    orderBy: [{ status: "asc" }, { dueAt: "desc" }, { createdAt: "desc" }],
    select: {
      id: true,
      title: true,
      status: true,
      dueAt: true,
      courseId: true,
      course: { select: { code: true } },
      section: { select: { name: true } },
      questions: { select: { maxPoints: true } },
    },
  });
  return rows.map((row) => ({
    id: row.id,
    title: row.title,
    courseId: row.courseId,
    courseCode: row.course.code,
    sectionName: row.section.name,
    dueAt: row.dueAt,
    state: assignmentState(row, now),
    questionCount: row.questions.length,
    points: totalPoints(row.questions),
  }));
}

/** Starts a draft in the course, for its first section (changed on the draft's page). */
export async function createAssignment(
  courseId: string,
  instructorId: string,
  input: { title: string }
): Promise<Result<{ assignmentId: string }>> {
  const problem = draftProblem({ title: input.title, instructions: "" });
  if (problem) return { ok: false, error: problem };
  const section = await db.section.findFirst({
    where: { courseId },
    orderBy: { name: "asc" },
    select: { id: true },
  });
  if (!section) return { ok: false, error: "Add a section to this course first." };
  const title = input.title.trim();
  const assignment = await db.assignment.create({
    data: { courseId, sectionId: section.id, title, createdById: instructorId },
    select: { id: true },
  });
  return {
    ok: true,
    message: `Draft “${title}” created. Add the deadline, the questions and the resources.`,
    assignmentId: assignment.id,
  };
}

/** One assignment with everything its page needs, or null when the instructor does not teach its course. */
export async function getAssignmentAdmin(instructorId: string, assignmentId: string) {
  const assignment = await db.assignment.findFirst({
    where: { id: assignmentId, course: { instructors: { some: { userId: instructorId } } } },
    select: {
      id: true,
      title: true,
      instructions: true,
      dueAt: true,
      status: true,
      publishedAt: true,
      updatedAt: true,
      aiTutorEnabled: true,
      course: {
        select: {
          id: true,
          code: true,
          title: true,
          sections: {
            orderBy: { name: "asc" },
            select: { id: true, name: true, _count: { select: { enrollments: true } } },
          },
        },
      },
      section: { select: { id: true, name: true } },
      questions: {
        orderBy: { position: "asc" },
        select: {
          id: true,
          type: true,
          prompt: true,
          maxPoints: true,
          conceptId: true,
          concept: { select: { name: true } },
          hints: {
            where: { status: "APPROVED" },
            orderBy: { position: "asc" },
            select: { text: true },
          },
        },
      },
      materials: { select: { materialId: true } },
      concepts: { select: { conceptId: true } },
      submissions: { select: { submittedAt: true } },
    },
  });
  if (!assignment) return null;
  const { submissions, ...rest } = assignment;
  return {
    ...rest,
    /** Students who submitted, and students who only saved a draft so far. */
    submitted: submissions.filter((s) => s.submittedAt !== null).length,
    drafts: submissions.filter((s) => s.submittedAt === null).length,
    course: {
      ...assignment.course,
      sections: assignment.course.sections.map((s) => ({
        id: s.id,
        name: s.name,
        students: s._count.enrollments,
      })),
    },
    questions: assignment.questions.map((q) => ({
      ...q,
      type: q.type as QuestionType,
      /** The concept the question tests (FR-056), or null. */
      conceptName: q.concept?.name ?? null,
      hints: q.hints.map((hint) => hint.text),
    })),
    materialIds: assignment.materials.map((m) => m.materialId),
    conceptIds: assignment.concepts.map((c) => c.conceptId),
    points: totalPoints(assignment.questions),
  };
}

export type AssignmentAdmin = NonNullable<Awaited<ReturnType<typeof getAssignmentAdmin>>>;

/**
 * FR-044: what an assignment of the course can be associated with — its
 * processed resources (with the published concepts each one covers) and its
 * published concepts.
 */
export async function assignmentOptions(courseId: string) {
  const [materials, concepts] = await Promise.all([
    db.material.findMany({
      where: { courseId, status: "PROCESSED" },
      orderBy: [{ module: "asc" }, { fileName: "asc" }],
      select: {
        id: true,
        fileName: true,
        module: true,
        sources: {
          where: { concept: { status: "PUBLISHED" } },
          select: { conceptId: true, concept: { select: { name: true } } },
        },
      },
    }),
    db.concept.findMany({
      where: { courseId, status: "PUBLISHED" },
      orderBy: { createdAt: "asc" },
      select: { id: true, name: true, emphasized: true },
    }),
  ]);
  return {
    materials: materials.map((m) => ({
      id: m.id,
      fileName: m.fileName,
      module: m.module,
      covers: [...new Set(m.sources.map((s) => s.concept.name))],
    })),
    concepts,
    sources: materials.flatMap((m) =>
      m.sources.map((s) => ({ conceptId: s.conceptId, materialId: m.id }))
    ),
  };
}

export type AssignmentInput = {
  title: string;
  instructions: string;
  dueAt: Date | null;
  sectionId: string;
  questions: QuestionInput[];
  materialIds: string[];
  conceptIds: string[];
};

/** Saves a draft: details, questions and the associated resources and concepts. */
export async function saveAssignment(
  courseId: string,
  assignmentId: string,
  input: AssignmentInput
): Promise<Result> {
  const assignment = await db.assignment.findFirst({
    where: { id: assignmentId, courseId },
    select: { status: true, questions: { select: { id: true } } },
  });
  if (!assignment) return { ok: false, error: "Assignment not found." };
  if (assignment.status !== "DRAFT") {
    return { ok: false, error: "This assignment is published. Return it to draft to change it." };
  }
  const problem = draftProblem(input);
  if (problem) return { ok: false, error: problem };

  const section = await db.section.findFirst({
    where: { id: input.sectionId, courseId },
    select: { id: true },
  });
  if (!section) return { ok: false, error: "Choose a section of this course." };

  const cleaned = cleanQuestions(input.questions);
  if (!cleaned.ok) return cleaned;
  const own = new Set(assignment.questions.map((q) => q.id));
  if (cleaned.questions.some((q) => q.id !== null && !own.has(q.id))) {
    return { ok: false, error: "Question not found." };
  }

  // FR-044: only resources and published concepts of this course.
  const materialIds = [...new Set(input.materialIds)];
  // A concept a question tests (FR-056) is associated with the assignment as well.
  const tested = cleaned.questions.flatMap((q) => (q.conceptId ? [q.conceptId] : []));
  const conceptIds = [...new Set([...input.conceptIds, ...tested])];
  const [materials, concepts] = await Promise.all([
    db.material.count({ where: { id: { in: materialIds }, courseId, status: "PROCESSED" } }),
    db.concept.count({ where: { id: { in: conceptIds }, courseId, status: "PUBLISHED" } }),
  ]);
  if (materials !== materialIds.length) {
    return { ok: false, error: "Choose resources of this course." };
  }
  if (concepts !== conceptIds.length) {
    return { ok: false, error: "Choose published concepts of this course." };
  }

  const kept = cleaned.questions.flatMap((q) => (q.id ? [q.id] : []));
  await db.$transaction(async (tx) => {
    await tx.assignment.update({
      where: { id: assignmentId },
      data: {
        title: input.title.trim(),
        instructions: input.instructions.trim(),
        dueAt: input.dueAt,
        sectionId: section.id,
      },
    });
    await tx.assignmentQuestion.deleteMany({ where: { assignmentId, id: { notIn: kept } } });
    for (const [position, q] of cleaned.questions.entries()) {
      const data = {
        position,
        type: q.type,
        prompt: q.prompt,
        maxPoints: q.maxPoints,
        conceptId: q.conceptId,
      };
      const question = q.id
        ? await tx.assignmentQuestion.update({ where: { id: q.id }, data, select: { id: true } })
        : await tx.assignmentQuestion.create({ data: { assignmentId, ...data }, select: { id: true } });
      // FR-022: hints the instructor writes are approved as written. Hints that
      // did not change are left alone, so the record of who used them is kept.
      const current = await tx.hint.findMany({
        where: { assignmentQuestionId: question.id },
        orderBy: { position: "asc" },
        select: { text: true },
      });
      if (current.map((hint) => hint.text).join("\n") !== q.hints.join("\n")) {
        await tx.hint.deleteMany({ where: { assignmentQuestionId: question.id } });
        await tx.hint.createMany({
          data: q.hints.map((text, hintPosition) => ({
            assignmentQuestionId: question.id,
            position: hintPosition,
            text,
            status: "APPROVED" as const,
          })),
        });
      }
    }
    await tx.assignmentMaterial.deleteMany({ where: { assignmentId } });
    await tx.assignmentMaterial.createMany({
      data: materialIds.map((materialId) => ({ assignmentId, materialId })),
    });
    // Concepts that stay keep their "required" mark from the approved rubric (FR-046).
    await tx.assignmentConcept.deleteMany({
      where: { assignmentId, conceptId: { notIn: conceptIds } },
    });
    await tx.assignmentConcept.createMany({
      data: conceptIds.map((conceptId) => ({ assignmentId, conceptId })),
      skipDuplicates: true,
    });
  });
  return { ok: true, message: "Draft saved." };
}

/** FR-043: makes a draft visible to the students of its section. */
export async function publishAssignment(
  courseId: string,
  assignmentId: string,
  now = new Date()
): Promise<Result> {
  const assignment = await db.assignment.findFirst({
    where: { id: assignmentId, courseId },
    select: {
      title: true,
      status: true,
      dueAt: true,
      section: { select: { name: true } },
      _count: { select: { questions: true } },
    },
  });
  if (!assignment) return { ok: false, error: "Assignment not found." };
  if (assignment.status === "PUBLISHED") {
    return { ok: false, error: "This assignment is already published." };
  }
  const problems = publishProblems(
    { dueAt: assignment.dueAt, questionCount: assignment._count.questions },
    now
  );
  if (problems.length > 0) {
    return { ok: false, error: `Not published yet. ${problems.join(" ")}` };
  }
  await db.assignment.update({
    where: { id: assignmentId },
    data: { status: "PUBLISHED", publishedAt: now },
  });
  return {
    ok: true,
    message: `“${assignment.title}” is published for ${assignment.section.name}. Submissions close ${dateTime(assignment.dueAt!)}.`,
  };
}

/**
 * Takes a published assignment back to draft so it can be changed. Refused
 * once a student has saved or submitted work on it: their answers belong to
 * the questions as they were published.
 */
export async function unpublishAssignment(courseId: string, assignmentId: string): Promise<Result> {
  const started = await db.submission.count({ where: { assignmentId, assignment: { courseId } } });
  if (started > 0) {
    return {
      ok: false,
      error: `${started} student${started === 1 ? " has" : "s have"} already started or submitted this assignment, so it can no longer return to draft.`,
    };
  }
  const { count } = await db.assignment.updateMany({
    where: { id: assignmentId, courseId, status: "PUBLISHED" },
    data: { status: "DRAFT", publishedAt: null },
  });
  if (count === 0) return { ok: false, error: "Only a published assignment can return to draft." };
  return { ok: true, message: "Back to draft. Students no longer see it until you publish again." };
}

/** Deletes a draft. A published assignment must return to draft first. */
export async function deleteDraft(courseId: string, assignmentId: string): Promise<Result> {
  const { count } = await db.assignment.deleteMany({
    where: { id: assignmentId, courseId, status: "DRAFT" },
  });
  if (count === 0) return { ok: false, error: "Only a draft of this course can be deleted." };
  return { ok: true, message: "Draft deleted." };
}
