import { byWeakThenName, groupHintUses, type HintAttempt } from "@/lib/assigned-practice";
import { db } from "@/lib/db";
import { countRatings, ratingFor, type RatingCounts } from "@/lib/rating";
import { currentMasteryOfGroup, masteryKey } from "@/server/mastery";

// Individual student profiles for instructors (WF-12). Everything is read
// through the course: a student who is not enrolled in the course cannot be
// opened through it, and only the concepts, hints and sessions of that course
// are shown (FR-040). Callers must have checked that the instructor teaches
// the course (NFR-08). These are individual records for an authorized
// instructor, not class statistics, so the five-student minimum does not apply.

export type RosterRow = {
  id: string;
  name: string;
  email: string;
  sectionId: string;
  sectionName: string;
  /** Published concepts of the course the student is currently Weak on. */
  weak: number;
  /** Published concepts the student has any rating for. */
  rated: number;
};

/** The students of a course (or of one of its sections), most weak concepts first. */
export async function getRoster(courseId: string, sectionId?: string): Promise<RosterRow[]> {
  const [enrollments, concepts] = await Promise.all([
    db.enrollment.findMany({
      where: { section: { courseId, ...(sectionId ? { id: sectionId } : {}) } },
      select: {
        user: { select: { id: true, name: true, email: true } },
        section: { select: { id: true, name: true } },
      },
    }),
    db.concept.findMany({ where: { courseId, status: "PUBLISHED" }, select: { id: true } }),
  ]);
  const mastery = await currentMasteryOfGroup(
    enrollments.map((e) => e.user.id),
    concepts.map((c) => c.id)
  );
  return enrollments
    .map(({ user, section }) => {
      const values = concepts.flatMap((concept) => {
        const value = mastery.get(masteryKey(user.id, concept.id));
        return value == null ? [] : [value];
      });
      return {
        id: user.id,
        name: user.name,
        email: user.email,
        sectionId: section.id,
        sectionName: section.name,
        weak: values.filter((value) => ratingFor(value) === "WEAK").length,
        rated: values.length,
      };
    })
    .sort(byWeakThenName);
}

export type ProfileConcept = {
  id: string;
  name: string;
  emphasized: boolean;
  /** Current mastery 0–100, or null when not rated yet. */
  mastery: number | null;
  measuredAt: Date | null;
};

export type StudentProfile = {
  student: { id: string; name: string; email: string };
  section: { id: string; name: string };
  /** Weakest first; concepts without a rating last. */
  concepts: ProfileConcept[];
  counts: RatingCounts;
  /** FR-059: hints requested in this course, grouped by attempt, newest first. */
  hints: HintAttempt[];
  hintCount: number;
};

/**
 * FR-040: one student's concept profile in one course, or null when the
 * student is not enrolled in that course.
 */
export async function getStudentProfile(
  courseId: string,
  studentId: string
): Promise<StudentProfile | null> {
  const enrollment = await db.enrollment.findFirst({
    where: { userId: studentId, section: { courseId } },
    select: {
      user: { select: { id: true, name: true, email: true } },
      section: { select: { id: true, name: true } },
    },
  });
  if (!enrollment) return null;

  const concepts = await db.concept.findMany({
    where: { courseId, status: "PUBLISHED" },
    orderBy: { createdAt: "asc" },
    select: { id: true, name: true, emphasized: true },
  });
  const [latest, uses] = await Promise.all([
    db.masteryRecord.findMany({
      where: { studentId, conceptId: { in: concepts.map((c) => c.id) } },
      orderBy: { recordedAt: "desc" },
      distinct: ["conceptId"],
      select: { conceptId: true, value: true, recordedAt: true },
    }),
    // Only hints on practice questions and assignments of this course.
    db.hintUsage.findMany({
      where: {
        studentId,
        hint: {
          OR: [{ question: { courseId } }, { assignmentQuestion: { assignment: { courseId } } }],
        },
      },
      orderBy: { createdAt: "asc" },
      select: {
        createdAt: true,
        sessionId: true,
        session: { select: { startedAt: true } },
        hint: {
          select: {
            position: true,
            text: true,
            question: { select: { id: true, prompt: true, concept: { select: { name: true } } } },
            assignmentQuestion: {
              select: {
                id: true,
                prompt: true,
                assignment: { select: { id: true, title: true } },
              },
            },
          },
        },
      },
    }),
  ]);
  const current = new Map(latest.map((row) => [row.conceptId, row]));
  const rows: ProfileConcept[] = concepts.map((concept) => ({
    ...concept,
    mastery: current.get(concept.id)?.value ?? null,
    measuredAt: current.get(concept.id)?.recordedAt ?? null,
  }));
  rows.sort((a, b) => (a.mastery ?? 101) - (b.mastery ?? 101));

  return {
    student: enrollment.user,
    section: enrollment.section,
    concepts: rows,
    counts: countRatings(rows.map((c) => c.mastery)),
    hints: groupHintUses(
      uses.map((use) => ({
        at: use.createdAt,
        sessionId: use.sessionId,
        sessionStartedAt: use.session?.startedAt ?? null,
        number: use.hint.position + 1,
        text: use.hint.text,
        questionId: use.hint.question?.id ?? use.hint.assignmentQuestion?.id ?? null,
        questionPrompt: use.hint.question?.prompt ?? use.hint.assignmentQuestion?.prompt ?? "",
        conceptName: use.hint.question?.concept.name ?? "",
        assignment: use.hint.assignmentQuestion?.assignment ?? null,
      }))
    ),
    hintCount: uses.length,
  };
}
