import { getAi } from "@/lib/ai";
import {
  MAX_CRITERIA_MESSAGES,
  cleanRubric,
  messageProblem,
  rubricState,
  type Criterion,
  type CriterionInput,
} from "@/lib/criteria";
import { db } from "@/lib/db";

// The grading-criteria conversation and the approved rubric of an assignment
// (WF-14: FR-045, FR-046, FR-047 · NFR-13). Every function works inside one
// course; callers must have checked that the instructor teaches it (NFR-08).
//
// Messages are only ever added, each in its own write, and never changed or
// removed, so the conversation can be reviewed later (FR-047) and a message
// that was confirmed is never lost (NFR-13). Nothing here reaches students.

export type Result = { ok: true; message: string } | { ok: false; error: string };

/** What the AI needs to know about the assignment and the conversation so far. */
async function chatContext(courseId: string, assignmentId: string) {
  const assignment = await db.assignment.findFirst({
    where: { id: assignmentId, courseId },
    select: {
      id: true,
      questions: { orderBy: { position: "asc" }, select: { type: true } },
      concepts: {
        orderBy: { concept: { createdAt: "asc" } },
        select: { conceptId: true, required: true, concept: { select: { name: true } } },
      },
      criteriaMessages: {
        orderBy: { seq: "asc" },
        select: { author: true, text: true, createdAt: true },
      },
    },
  });
  if (!assignment) return null;
  const answers = assignment.criteriaMessages.filter((m) => m.author === "INSTRUCTOR");
  return {
    assignment,
    ai: {
      questionTypes: assignment.questions.map((q) => q.type as string),
      conceptNames: assignment.concepts.map((c) => c.concept.name),
      answers: answers.map((m) => m.text),
    },
    messageCount: assignment.criteriaMessages.length,
    lastAuthor: assignment.criteriaMessages.at(-1)?.author ?? null,
    lastAnswerAt: answers.at(-1)?.createdAt ?? null,
  };
}

/** Adds Schola's next question. Its own write: the instructor's message is already saved. */
async function addScholaMessage(courseId: string, assignmentId: string): Promise<boolean> {
  const context = await chatContext(courseId, assignmentId);
  if (!context) return false;
  const text = await getAi().nextCriteriaQuestion(context.ai);
  await db.criteriaMessage.create({ data: { assignmentId, author: "SCHOLA", text } });
  return true;
}

/** FR-045: starts the saved conversation with Schola's first question. Does nothing when it exists. */
export async function startCriteriaChat(courseId: string, assignmentId: string): Promise<Result> {
  const context = await chatContext(courseId, assignmentId);
  if (!context) return { ok: false, error: "Assignment not found." };
  if (context.messageCount > 0) return { ok: true, message: "The conversation continues below." };
  await addScholaMessage(courseId, assignmentId);
  return { ok: true, message: "Conversation started. Answer Schola’s first question." };
}

/**
 * FR-045, FR-047, NFR-13: saves the instructor's answer at once, then asks the
 * next question. If the question cannot be produced the answer stays saved,
 * and `continueCriteriaChat` asks again.
 */
export async function sendCriteriaMessage(
  courseId: string,
  assignmentId: string,
  instructorId: string,
  text: string
): Promise<Result> {
  const problem = messageProblem(text);
  if (problem) return { ok: false, error: problem };
  const context = await chatContext(courseId, assignmentId);
  if (!context) return { ok: false, error: "Assignment not found." };
  if (context.messageCount === 0) {
    return { ok: false, error: "Start the conversation first." };
  }
  if (context.messageCount >= MAX_CRITERIA_MESSAGES) {
    return {
      ok: false,
      error: "This conversation is full. Put any further requirement into the rubric directly.",
    };
  }
  await db.criteriaMessage.create({
    data: { assignmentId, author: "INSTRUCTOR", authorId: instructorId, text: text.trim() },
  });
  try {
    await addScholaMessage(courseId, assignmentId);
  } catch (error) {
    console.error("Criteria chat: the answer is saved, the next question failed.", error);
    return {
      ok: true,
      message: "Your answer is saved. Schola could not reply just now; ask it to continue.",
    };
  }
  return { ok: true, message: "Answer saved." };
}

/** Asks Schola for its next question when the last saved message is the instructor's. */
export async function continueCriteriaChat(courseId: string, assignmentId: string): Promise<Result> {
  const context = await chatContext(courseId, assignmentId);
  if (!context) return { ok: false, error: "Assignment not found." };
  if (context.lastAuthor !== "INSTRUCTOR") {
    return { ok: false, error: "Schola is waiting for your answer." };
  }
  await addScholaMessage(courseId, assignmentId);
  return { ok: true, message: "Schola continued the conversation." };
}

/** FR-046: stores the rubric and the required concepts the instructor approves. */
export async function saveRubric(
  courseId: string,
  assignmentId: string,
  instructorId: string,
  input: { criteria: CriterionInput[]; requiredConceptIds: string[] }
): Promise<Result> {
  const assignment = await db.assignment.findFirst({
    where: { id: assignmentId, courseId },
    select: { concepts: { select: { conceptId: true } } },
  });
  if (!assignment) return { ok: false, error: "Assignment not found." };
  const cleaned = cleanRubric(input.criteria);
  if (!cleaned.ok) return cleaned;
  // Required concepts are chosen among the concepts the assignment is associated with.
  const linked = new Set(assignment.concepts.map((c) => c.conceptId));
  const required = [...new Set(input.requiredConceptIds)];
  if (required.some((id) => !linked.has(id))) {
    return { ok: false, error: "Choose required concepts among the concepts of this assignment." };
  }

  await db.$transaction([
    db.rubricCriterion.deleteMany({ where: { assignmentId } }),
    db.rubricCriterion.createMany({
      data: cleaned.criteria.map((criterion, position) => ({ assignmentId, position, ...criterion })),
    }),
    db.assignmentConcept.updateMany({ where: { assignmentId }, data: { required: false } }),
    db.assignmentConcept.updateMany({
      where: { assignmentId, conceptId: { in: required } },
      data: { required: true },
    }),
    db.assignment.update({
      where: { id: assignmentId },
      data: { rubricApprovedAt: new Date(), rubricApprovedById: instructorId },
    }),
  ]);
  const count = cleaned.criteria.length;
  return {
    ok: true,
    message: `Rubric approved: ${count} ${count === 1 ? "criterion" : "criteria"}, ${required.length} required concept${required.length === 1 ? "" : "s"}. It will be used to draft the grades.`,
  };
}

/** Everything the criteria page shows, or null when the instructor does not teach the course. */
export async function getCriteria(instructorId: string, assignmentId: string) {
  const assignment = await db.assignment.findFirst({
    where: { id: assignmentId, course: { instructors: { some: { userId: instructorId } } } },
    select: {
      id: true,
      title: true,
      status: true,
      courseId: true,
      rubricApprovedAt: true,
      rubricApprovedBy: { select: { name: true } },
      course: { select: { code: true } },
      section: { select: { name: true } },
      rubric: {
        orderBy: { position: "asc" },
        select: { name: true, description: true, weight: true },
      },
      criteriaMessages: {
        orderBy: { seq: "asc" },
        select: {
          id: true,
          author: true,
          text: true,
          createdAt: true,
          writtenBy: { select: { name: true } },
        },
      },
    },
  });
  if (!assignment) return null;
  const context = (await chatContext(assignment.courseId, assignmentId))!;
  const concepts = context.assignment.concepts.map((c) => ({
    id: c.conceptId,
    name: c.concept.name,
    required: c.required,
  }));
  // Schola's proposal from the answers so far; only shown, never stored by itself.
  const proposed = await getAi().proposeRubric(context.ai);
  const proposal: { criteria: Criterion[]; requiredConceptIds: string[] } = {
    criteria: proposed.criteria,
    requiredConceptIds: concepts
      .filter((c) => proposed.requiredConcepts.includes(c.name))
      .map((c) => c.id),
  };
  return {
    assignment: {
      id: assignment.id,
      title: assignment.title,
      status: assignment.status,
      courseId: assignment.courseId,
      courseCode: assignment.course.code,
      sectionName: assignment.section.name,
    },
    messages: assignment.criteriaMessages.map((m) => ({
      id: m.id,
      author: m.author,
      authorName: m.author === "SCHOLA" ? "Schola" : (m.writtenBy?.name ?? "Instructor"),
      text: m.text,
      createdAt: m.createdAt,
    })),
    answers: context.ai.answers.length,
    /** True when the instructor's last answer has no reply from Schola yet. */
    awaitingSchola: context.lastAuthor === "INSTRUCTOR",
    concepts,
    rubric: assignment.rubric,
    approvedAt: assignment.rubricApprovedAt,
    approvedBy: assignment.rubricApprovedBy?.name ?? null,
    state: rubricState(assignment.rubricApprovedAt, context.lastAnswerAt),
    proposal,
  };
}

export type CriteriaView = NonNullable<Awaited<ReturnType<typeof getCriteria>>>;

/** Short status of the criteria for the assignment page. */
export async function criteriaSummary(assignmentId: string) {
  const assignment = await db.assignment.findUnique({
    where: { id: assignmentId },
    select: {
      rubricApprovedAt: true,
      rubric: { orderBy: { position: "asc" }, select: { name: true, weight: true } },
      concepts: { where: { required: true }, select: { concept: { select: { name: true } } } },
      _count: { select: { criteriaMessages: true } },
    },
  });
  return {
    started: (assignment?._count.criteriaMessages ?? 0) > 0,
    approvedAt: assignment?.rubricApprovedAt ?? null,
    criteria: assignment?.rubric ?? [],
    requiredConcepts: assignment?.concepts.map((c) => c.concept.name) ?? [],
  };
}
