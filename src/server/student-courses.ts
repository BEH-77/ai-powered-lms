import { db } from "@/lib/db";
import { inDays } from "@/lib/dates";
import { average, countRatings, ratingFor, type RatingCounts } from "@/lib/rating";
import { dueForReminder } from "@/lib/reminder-rule";
import { enrolledSections, type EnrolledSection } from "@/server/access";
import { currentMastery } from "@/server/mastery";
import { openAssignmentsFor } from "@/server/submissions";

// What a student sees about their own courses (WF-02, WF-03). Everything is
// filtered by the student's id and enrollments (NFR-07).

export type ConceptStanding = {
  id: string;
  name: string;
  emphasized: boolean;
  /** Current mastery 0–100, or null when not rated yet. */
  mastery: number | null;
};

export type UpcomingItem = {
  id: string;
  kind: "ASSESSMENT" | "ASSIGNMENT";
  title: string;
  courseId: string;
  courseTitle: string;
  at: Date;
  /** Concept ids this item covers. */
  conceptIds: string[];
  /** How many of those the student is currently Weak on. */
  weakConcepts: number;
  href: string;
};

export type StudentCourse = EnrolledSection & {
  concepts: ConceptStanding[];
  counts: RatingCounts;
  averageMastery: number | null;
  next: UpcomingItem | null;
};

export async function getStudentCourses(
  studentId: string,
  now: Date
): Promise<{ courses: StudentCourse[]; upcoming: UpcomingItem[] }> {
  const sections = await enrolledSections(studentId);
  const courseIds = sections.map((s) => s.courseId);

  const [concepts, assessments, assignments] = await Promise.all([
    db.concept.findMany({
      where: { courseId: { in: courseIds }, status: "PUBLISHED" },
      orderBy: { createdAt: "asc" },
      select: { id: true, courseId: true, name: true, emphasized: true },
    }),
    db.assessment.findMany({
      where: { sectionId: { in: sections.map((s) => s.sectionId) }, scheduledAt: { gt: now } },
      orderBy: { scheduledAt: "asc" },
      select: {
        id: true,
        title: true,
        courseId: true,
        scheduledAt: true,
        questions: { select: { conceptId: true } },
      },
    }),
    // Assignments still open that the student has not submitted yet.
    openAssignmentsFor(
      studentId,
      sections.map((s) => s.sectionId),
      now
    ),
  ]);
  const mastery = await currentMastery(
    studentId,
    concepts.map((c) => c.id)
  );
  const isWeak = (conceptId: string) => {
    const value = mastery.get(conceptId);
    return value != null && ratingFor(value) === "WEAK";
  };
  const titleOf = new Map(sections.map((s) => [s.courseId, s.courseTitle]));

  const upcoming: UpcomingItem[] = [
    ...assessments.map((a): UpcomingItem => {
      const conceptIds = [
        ...new Set(a.questions.flatMap((q) => (q.conceptId ? [q.conceptId] : []))),
      ];
      return {
        id: a.id,
        kind: "ASSESSMENT",
        title: a.title,
        courseId: a.courseId,
        courseTitle: titleOf.get(a.courseId) ?? "",
        at: a.scheduledAt,
        conceptIds,
        weakConcepts: conceptIds.filter(isWeak).length,
        href: `/student/courses/${a.courseId}`,
      };
    }),
    ...assignments.map((a): UpcomingItem => {
      const conceptIds = a.concepts.map((c) => c.conceptId);
      return {
        id: a.id,
        kind: "ASSIGNMENT",
        title: a.title,
        courseId: a.courseId,
        courseTitle: titleOf.get(a.courseId) ?? "",
        at: a.dueAt!,
        conceptIds,
        weakConcepts: conceptIds.filter(isWeak).length,
        href: `/student/assignments?open=${a.id}`,
      };
    }),
  ].sort((a, b) => a.at.getTime() - b.at.getTime());

  const courses = sections.map((section) => {
    const standing = concepts
      .filter((c) => c.courseId === section.courseId)
      .map((c) => ({
        id: c.id,
        name: c.name,
        emphasized: c.emphasized,
        mastery: mastery.get(c.id) ?? null,
      }));
    const rated = standing.flatMap((c) => (c.mastery == null ? [] : [c.mastery]));
    return {
      ...section,
      concepts: standing,
      counts: countRatings(standing.map((c) => c.mastery)),
      averageMastery: average(rated),
      // FR-003: the next scheduled assessment of the course (assignments are not assessments).
      next:
        upcoming.find((u) => u.kind === "ASSESSMENT" && u.courseId === section.courseId) ?? null,
    };
  });

  return { courses, upcoming };
}

export const REMINDER_KIND = "ASSESSMENT_48H";

export type Reminder = { id: string; title: string; body: string; href: string };

/**
 * FR-033: creates the 48-hour reminders that are due for an opted-in student
 * and returns the ones not dismissed yet. v1 has no background job or email:
 * the reminder is created the first time the student opens Schola inside
 * the 48-hour window.
 */
export async function syncReminders(
  studentId: string,
  optedIn: boolean,
  upcoming: UpcomingItem[],
  now: Date
): Promise<Reminder[]> {
  if (!optedIn) return [];
  const due = upcoming.filter((item) => dueForReminder(item.at, now));
  for (const item of due) {
    const body =
      item.weakConcepts > 0
        ? `${item.title} is ${inDays(item.at, now)} and covers ${item.weakConcepts} weak concept${item.weakConcepts === 1 ? "" : "s"}`
        : `${item.title} is ${inDays(item.at, now)}`;
    const data = { title: item.courseTitle, body, href: item.href };
    await db.notification.upsert({
      where: { userId_kind_refId: { userId: studentId, kind: REMINDER_KIND, refId: item.id } },
      update: data,
      create: { userId: studentId, kind: REMINDER_KIND, refId: item.id, ...data },
    });
  }
  return db.notification.findMany({
    where: {
      userId: studentId,
      kind: REMINDER_KIND,
      readAt: null,
      refId: { in: due.map((item) => item.id) },
    },
    orderBy: { createdAt: "asc" },
    select: { id: true, title: true, body: true, href: true },
  });
}
