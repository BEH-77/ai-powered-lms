import {
  assignedStatus,
  assignmentProblem,
  type AssignTarget,
  type AssignedStatus,
  type ConceptSession,
} from "@/lib/assigned-practice";
import { db } from "@/lib/db";
import { enrolledSections } from "@/server/access";

// FR-041: an instructor gives a concept practice set and / or a feedback note
// to one student or to a whole section. Instructor functions take the course
// id and never reach outside it; callers must have checked that the
// instructor teaches the course (NFR-08). A student only ever gets what was
// given to them or to their own section (NFR-07).

export type Result = { ok: true; message: string } | { ok: false; error: string };

const LIST_LIMIT = 20;

/** The student's practice sessions per concept, to tell whether assigned practice was done. */
async function sessionsByConcept(studentId: string, conceptIds: string[]) {
  const byConcept = new Map<string, ConceptSession[]>();
  if (conceptIds.length === 0) return byConcept;
  const sessions = await db.practiceSession.findMany({
    where: { studentId, kind: "PRACTICE", concepts: { some: { conceptId: { in: conceptIds } } } },
    select: {
      endedAt: true,
      concepts: { select: { conceptId: true } },
      _count: { select: { attempts: true } },
    },
  });
  for (const session of sessions) {
    for (const { conceptId } of session.concepts) {
      byConcept.set(conceptId, [
        ...(byConcept.get(conceptId) ?? []),
        { endedAt: session.endedAt, answers: session._count.attempts },
      ]);
    }
  }
  return byConcept;
}

function conceptIdsOf(rows: { conceptId: string | null }[]): string[] {
  return [...new Set(rows.flatMap((row) => (row.conceptId ? [row.conceptId] : [])))];
}

// ─── Instructor side ────────────────────────────────────────────────────────

/** Gives practice and / or a note to one student or one section of the course. */
export async function assignPractice(
  courseId: string,
  instructorId: string,
  input: { target: AssignTarget | null; conceptId: string | null; note: string }
): Promise<Result> {
  const note = input.note.trim();
  const conceptId = input.conceptId || null;
  if (!input.target) return { ok: false, error: "Choose who this is for." };
  const problem = assignmentProblem({ conceptId, note });
  if (problem) return { ok: false, error: problem };

  let conceptName: string | null = null;
  if (conceptId) {
    // Students only practise published concepts with approved questions.
    const concept = await db.concept.findFirst({
      where: { id: conceptId, courseId, status: "PUBLISHED" },
      select: {
        name: true,
        _count: { select: { questions: { where: { status: "APPROVED" } } } },
      },
    });
    if (!concept) return { ok: false, error: "Choose a published concept of this course." };
    if (concept._count.questions === 0) {
      return {
        ok: false,
        error: `"${concept.name}" has no approved practice questions yet. Approve some first.`,
      };
    }
    conceptName = concept.name;
  }

  let recipient: string;
  let target: { studentId: string } | { sectionId: string };
  if (input.target.kind === "STUDENT") {
    const enrollment = await db.enrollment.findFirst({
      where: { userId: input.target.id, section: { courseId } },
      select: { user: { select: { id: true, name: true } } },
    });
    if (!enrollment) return { ok: false, error: "That student is not enrolled in this course." };
    recipient = enrollment.user.name;
    target = { studentId: enrollment.user.id };
  } else {
    const section = await db.section.findFirst({
      where: { id: input.target.id, courseId },
      select: { id: true, name: true, _count: { select: { enrollments: true } } },
    });
    if (!section) return { ok: false, error: "That section is not part of this course." };
    if (section._count.enrollments === 0) {
      return { ok: false, error: `${section.name} has no students yet.` };
    }
    const size = section._count.enrollments;
    recipient = `${section.name} (${size} student${size === 1 ? "" : "s"})`;
    target = { sectionId: section.id };
  }

  await db.assignedPractice.create({
    data: { courseId, conceptId, note, assignedById: instructorId, ...target },
  });
  return {
    ok: true,
    message: conceptName
      ? `Practice on “${conceptName}” assigned to ${recipient}${note ? ", with your note" : ""}.`
      : `Feedback note sent to ${recipient}.`,
  };
}

/** Takes back something that was assigned in this course. */
export async function withdrawAssigned(courseId: string, assignedId: string): Promise<Result> {
  const { count } = await db.assignedPractice.deleteMany({ where: { id: assignedId, courseId } });
  if (count === 0) return { ok: false, error: "Nothing to withdraw: it was not found in this course." };
  return { ok: true, message: "Withdrawn. Students no longer see it." };
}

export type AssignedItem = {
  id: string;
  conceptName: string | null;
  note: string;
  createdAt: Date;
  assignedBy: string | null;
  /** "Section A" or the student's name. */
  recipient: string;
  forSection: boolean;
  /** Only when a student was given: where that student stands. */
  status: AssignedStatus | null;
};

/**
 * What was assigned in the course: for one student (given to them or to their
 * section, with their status), or — without a student — to whole sections.
 */
export async function listAssigned(
  courseId: string,
  student?: { id: string; sectionId: string }
): Promise<AssignedItem[]> {
  const rows = await db.assignedPractice.findMany({
    where: {
      courseId,
      OR: student
        ? [{ studentId: student.id }, { sectionId: student.sectionId }]
        : [{ sectionId: { not: null } }],
    },
    orderBy: { createdAt: "desc" },
    take: LIST_LIMIT,
    select: {
      id: true,
      conceptId: true,
      note: true,
      createdAt: true,
      concept: { select: { name: true } },
      section: { select: { name: true } },
      student: { select: { name: true } },
      assignedBy: { select: { name: true } },
    },
  });
  const sessions = student ? await sessionsByConcept(student.id, conceptIdsOf(rows)) : null;
  return rows.map((row) => ({
    id: row.id,
    conceptName: row.concept?.name ?? null,
    note: row.note,
    createdAt: row.createdAt,
    assignedBy: row.assignedBy?.name ?? null,
    recipient: row.section?.name ?? row.student?.name ?? "",
    forSection: row.section !== null,
    status: sessions
      ? assignedStatus(
          { hasConcept: row.conceptId !== null, createdAt: row.createdAt },
          row.conceptId ? (sessions.get(row.conceptId) ?? []) : []
        )
      : null,
  }));
}

// ─── Student side ───────────────────────────────────────────────────────────

export type StudentAssigned = {
  id: string;
  courseId: string;
  courseTitle: string;
  conceptId: string | null;
  conceptName: string | null;
  /** False when the concept has no approved questions (any more). */
  canPractise: boolean;
  note: string;
  createdAt: Date;
  assignedBy: string | null;
  /** Given to the student's whole section rather than to them alone. */
  forSection: boolean;
  status: AssignedStatus;
};

/** What the student's instructors gave them or their sections, newest first. */
export async function assignedFor(studentId: string): Promise<StudentAssigned[]> {
  const sections = await enrolledSections(studentId);
  const rows = await db.assignedPractice.findMany({
    where: {
      OR: [{ studentId }, { sectionId: { in: sections.map((s) => s.sectionId) } }],
      // Only courses the student is (still) enrolled in.
      courseId: { in: sections.map((s) => s.courseId) },
    },
    orderBy: { createdAt: "desc" },
    take: LIST_LIMIT,
    select: {
      id: true,
      courseId: true,
      conceptId: true,
      sectionId: true,
      note: true,
      createdAt: true,
      course: { select: { title: true } },
      assignedBy: { select: { name: true } },
      concept: {
        select: {
          name: true,
          status: true,
          _count: { select: { questions: { where: { status: "APPROVED" } } } },
        },
      },
    },
  });
  const sessions = await sessionsByConcept(studentId, conceptIdsOf(rows));
  return rows.map((row) => ({
    id: row.id,
    courseId: row.courseId,
    courseTitle: row.course.title,
    conceptId: row.conceptId,
    conceptName: row.concept?.name ?? null,
    canPractise:
      row.concept !== null && row.concept.status === "PUBLISHED" && row.concept._count.questions > 0,
    note: row.note,
    createdAt: row.createdAt,
    assignedBy: row.assignedBy?.name ?? null,
    forSection: row.sectionId !== null,
    status: assignedStatus(
      { hasConcept: row.conceptId !== null, createdAt: row.createdAt },
      row.conceptId ? (sessions.get(row.conceptId) ?? []) : []
    ),
  }));
}

/** Published concepts of the course with the number of questions students can practise. */
export async function assignableConcepts(courseId: string) {
  const concepts = await db.concept.findMany({
    where: { courseId, status: "PUBLISHED" },
    orderBy: { createdAt: "asc" },
    select: {
      id: true,
      name: true,
      _count: { select: { questions: { where: { status: "APPROVED" } } } },
    },
  });
  return concepts.map((c) => ({ id: c.id, name: c.name, questions: c._count.questions }));
}
