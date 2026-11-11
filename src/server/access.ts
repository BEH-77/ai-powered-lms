import { db } from "@/lib/db";

// Who may see what (NFR-07, NFR-08). Every page, server action and file
// route asks these functions; nothing else decides access.

export type EnrolledSection = {
  sectionId: string;
  sectionName: string;
  courseId: string;
  courseCode: string;
  courseTitle: string;
};

/** Sections a student is enrolled in, with their course. */
export async function enrolledSections(studentId: string): Promise<EnrolledSection[]> {
  const rows = await db.enrollment.findMany({
    where: { userId: studentId },
    select: {
      section: {
        select: {
          id: true,
          name: true,
          course: { select: { id: true, code: true, title: true } },
        },
      },
    },
    orderBy: { section: { course: { code: "asc" } } },
  });
  return rows.map(({ section }) => ({
    sectionId: section.id,
    sectionName: section.name,
    courseId: section.course.id,
    courseCode: section.course.code,
    courseTitle: section.course.title,
  }));
}

/** The student's section in a course, or null when not enrolled. */
export async function enrollmentIn(
  studentId: string,
  courseId: string
): Promise<EnrolledSection | null> {
  const sections = await enrolledSections(studentId);
  return sections.find((s) => s.courseId === courseId) ?? null;
}

export async function teachesCourse(instructorId: string, courseId: string): Promise<boolean> {
  const row = await db.courseInstructor.findUnique({
    where: { courseId_userId: { courseId, userId: instructorId } },
    select: { courseId: true },
  });
  return row !== null;
}

export async function taughtCourseIds(instructorId: string): Promise<string[]> {
  const rows = await db.courseInstructor.findMany({
    where: { userId: instructorId },
    select: { courseId: true },
  });
  return rows.map((r) => r.courseId);
}

/** Ids of the students enrolled in a section, or in every section of a course. */
export async function studentIdsOf(scope: { sectionId: string } | { courseId: string }) {
  const rows = await db.enrollment.findMany({
    where: "sectionId" in scope ? { sectionId: scope.sectionId } : { section: { courseId: scope.courseId } },
    select: { userId: true },
    distinct: ["userId"],
  });
  return rows.map((r) => r.userId);
}
