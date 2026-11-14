// "Ask AI" tutor conversations (practice sessions; assignments whose
// instructor turned it on). Every call checks, before anything reaches the
// AI provider, that the user is a student enrolled in the course and that
// the task allows the tutor; then the limits. Only the task, the course
// content and the student's words are sent (no names, emails or ids).

import { getAi, tutorIsLive } from "@/lib/ai";
import { TutorUnavailable } from "@/lib/ai/groq";
import {
  HISTORY_TURNS,
  limitProblem,
  messageProblem,
  type TutorInput,
  type TutorMode,
  type TutorTurn,
} from "@/lib/ai/tutor";
import { db } from "@/lib/db";
import { getPractice } from "@/server/practice";

export type TutorTarget =
  | { kind: "assignment"; assignmentId: string; questionId: string }
  | { kind: "practice"; sessionId: string };

export type TutorMessage = { id: string; role: TutorTurn["role"]; content: string; createdAt: Date };

export type TutorResult =
  | { ok: true; messages: TutorMessage[]; refused: boolean }
  | { ok: false; error: string; messages?: TutorMessage[] };

type Context = {
  mode: TutorMode;
  courseId: string;
  courseTitle: string;
  question: string;
  where: { assignmentId: string } | { sessionId: string };
  assignmentQuestionId: string | null;
};

const UNAVAILABLE: Record<TutorUnavailable["kind"], string> = {
  timeout: "Ask AI took too long to answer. Try again in a moment; your question was not lost.",
  busy: "Ask AI is busy right now. Wait a minute and try again.",
  unavailable: "Ask AI is not reachable right now. You can keep working; try again later.",
  config: "Ask AI is not set up on this server yet.",
};

/** The student's own sections. */
async function sectionIdsOf(studentId: string): Promise<string[]> {
  const rows = await db.enrollment.findMany({ where: { userId: studentId }, select: { sectionId: true } });
  return rows.map((r) => r.sectionId);
}

/**
 * The assignment as the tutor may use it: published, in one of the student's
 * sections, tutor turned on, still open, and the question belongs to it.
 */
async function assignmentContext(
  studentId: string,
  assignmentId: string,
  questionId: string,
  now: Date
): Promise<Context | string> {
  const assignment = await db.assignment.findFirst({
    where: { id: assignmentId, status: "PUBLISHED", sectionId: { in: await sectionIdsOf(studentId) } },
    select: {
      aiTutorEnabled: true,
      dueAt: true,
      courseId: true,
      course: { select: { title: true } },
      questions: { where: { id: questionId }, select: { id: true, prompt: true } },
    },
  });
  if (!assignment) return "Assignment not found.";
  if (!assignment.aiTutorEnabled) return "Your instructor has not turned on Ask AI for this assignment.";
  if (!assignment.dueAt || assignment.dueAt <= now) return "The deadline has passed. Ask AI is closed for this assignment.";
  const question = assignment.questions[0];
  if (!question) return "Choose one of this assignment's questions.";
  return {
    mode: "assignment",
    courseId: assignment.courseId,
    courseTitle: assignment.course.title,
    question: question.prompt,
    where: { assignmentId },
    assignmentQuestionId: question.id,
  };
}

/** The practice session as the tutor may use it: the student's own, with its current question. */
async function practiceContext(studentId: string, sessionId: string): Promise<Context | string> {
  const view = await getPractice(studentId, sessionId);
  if (!view) return "Practice session not found.";
  return {
    mode: "practice",
    courseId: view.courseId,
    courseTitle: view.courseTitle,
    question: view.question?.prompt ?? `Practice on ${view.concept.name}.`,
    where: { sessionId },
    assignmentQuestionId: null,
  };
}

async function contextFor(studentId: string, target: TutorTarget, now: Date): Promise<Context | string> {
  // Students only (an instructor or a stranger gets "not found").
  const student = await db.user.findFirst({ where: { id: studentId, role: "STUDENT" }, select: { id: true } });
  if (!student) return target.kind === "assignment" ? "Assignment not found." : "Practice session not found.";
  return target.kind === "assignment"
    ? assignmentContext(studentId, target.assignmentId, target.questionId, now)
    : practiceContext(studentId, target.sessionId);
}

/** The student's conversation on this assignment or practice session, oldest first. */
export async function tutorConversation(studentId: string, target: TutorTarget): Promise<TutorMessage[]> {
  const where =
    target.kind === "assignment" ? { assignmentId: target.assignmentId } : { sessionId: target.sessionId };
  return db.aiTutorMessage.findMany({
    where: { studentId, ...where },
    orderBy: { createdAt: "asc" },
    select: { id: true, role: true, content: true, createdAt: true },
  });
}

/** Whether the panel should show for this assignment (turned on, open, the student's own). */
export async function assignmentTutorOpen(studentId: string, assignmentId: string, now = new Date()) {
  const assignment = await db.assignment.findFirst({
    where: { id: assignmentId, status: "PUBLISHED", sectionId: { in: await sectionIdsOf(studentId) } },
    select: { aiTutorEnabled: true, dueAt: true },
  });
  return Boolean(assignment?.aiTutorEnabled && assignment.dueAt && assignment.dueAt > now);
}

/**
 * Sends one student message: access, limits, then the tutor. The question
 * and the reply are stored together, only once the reply is there, so a
 * failed call costs the student nothing and leaves no half conversation.
 */
export async function askTutor(
  studentId: string,
  target: TutorTarget,
  message: string,
  now = new Date()
): Promise<TutorResult> {
  const problem = messageProblem(message);
  if (problem) return { ok: false, error: problem };
  const context = await contextFor(studentId, target, now);
  if (typeof context === "string") return { ok: false, error: context };

  const dayStart = new Date(now);
  dayStart.setHours(0, 0, 0, 0);
  const [today, onAssignment, history, concepts] = await Promise.all([
    db.aiTutorMessage.count({ where: { studentId, role: "STUDENT", createdAt: { gte: dayStart } } }),
    "assignmentId" in context.where
      ? db.aiTutorMessage.count({ where: { studentId, role: "STUDENT", assignmentId: context.where.assignmentId } })
      : Promise.resolve(null),
    db.aiTutorMessage.findMany({
      where: { studentId, ...context.where },
      orderBy: { createdAt: "desc" },
      take: HISTORY_TURNS,
      select: { role: true, content: true },
    }),
    db.concept.findMany({
      where: { courseId: context.courseId, status: "PUBLISHED" },
      orderBy: { createdAt: "asc" },
      select: { name: true, description: true },
    }),
  ]);
  const limit = limitProblem({ today, onAssignment });
  if (limit) return { ok: false, error: limit };

  const input: TutorInput = {
    mode: context.mode,
    courseTitle: context.courseTitle,
    question: context.question,
    concepts,
    history: history.reverse(),
    message: message.trim(),
  };
  let reply;
  try {
    reply = await getAi().tutorReply(input);
  } catch (error) {
    const kind = error instanceof TutorUnavailable ? error.kind : "unavailable";
    return { ok: false, error: UNAVAILABLE[kind], messages: await tutorConversation(studentId, target) };
  }

  const base = {
    studentId,
    courseId: context.courseId,
    assignmentQuestionId: context.assignmentQuestionId,
    ...context.where,
  };
  const asked = new Date(now.getTime());
  await db.aiTutorMessage.createMany({
    data: [
      { ...base, role: "STUDENT", content: input.message, createdAt: asked },
      { ...base, role: "TUTOR", content: reply.text, createdAt: new Date(asked.getTime() + 1) },
    ],
  });
  return { ok: true, refused: reply.refused, messages: await tutorConversation(studentId, target) };
}

/** Whether replies come from the real model (shown in the panel). */
export function tutorSource(): "groq" | "mock" {
  return tutorIsLive() ? "groq" : "mock";
}

// ---- instructors ----------------------------------------------------------------

/** FR (Ask AI): turns the tutor on or off for an assignment of a course the instructor teaches. */
export async function setAssignmentTutor(instructorId: string, assignmentId: string, enabled: boolean) {
  const { count } = await db.assignment.updateMany({
    where: { id: assignmentId, course: { instructors: { some: { userId: instructorId } } } },
    data: { aiTutorEnabled: enabled },
  });
  return count === 1;
}

/**
 * The students' Ask AI conversations on an assignment, read-only, for an
 * instructor of its course (NFR-08); null when the assignment is not theirs.
 */
export async function assignmentTutorConversations(instructorId: string, assignmentId: string) {
  const assignment = await db.assignment.findFirst({
    where: { id: assignmentId, course: { instructors: { some: { userId: instructorId } } } },
    select: {
      id: true,
      title: true,
      aiTutorEnabled: true,
      course: { select: { code: true, title: true } },
      questions: { orderBy: { position: "asc" }, select: { id: true, position: true } },
    },
  });
  if (!assignment) return null;
  const messages = await db.aiTutorMessage.findMany({
    where: { assignmentId },
    orderBy: [{ studentId: "asc" }, { createdAt: "asc" }],
    select: {
      id: true,
      role: true,
      content: true,
      createdAt: true,
      assignmentQuestionId: true,
      student: { select: { id: true, name: true, email: true } },
    },
  });
  const number = new Map(assignment.questions.map((q, i) => [q.id, i + 1]));
  const byStudent = new Map<string, { student: { id: string; name: string | null; email: string }; messages: typeof messages }>();
  for (const message of messages) {
    const entry = byStudent.get(message.student.id) ?? { student: message.student, messages: [] };
    entry.messages.push(message);
    byStudent.set(message.student.id, entry);
  }
  return {
    assignment,
    conversations: [...byStudent.values()]
      .sort((a, b) => (a.student.name ?? a.student.email).localeCompare(b.student.name ?? b.student.email))
      .map(({ student, messages: list }) => ({
        student,
        messages: list.map((m) => ({
          id: m.id,
          role: m.role,
          content: m.content,
          createdAt: m.createdAt,
          questionNumber: m.assignmentQuestionId ? (number.get(m.assignmentQuestionId) ?? null) : null,
        })),
      })),
  };
}

/** How many students have an Ask AI conversation on an assignment (for the instructor's link). */
export async function tutorStudentCount(assignmentId: string): Promise<number> {
  const rows = await db.aiTutorMessage.groupBy({ by: ["studentId"], where: { assignmentId } });
  return rows.length;
}
