import { db } from "@/lib/db";
import { sameSectionName, type RosterRow } from "@/lib/roster";
import { removeStored } from "@/lib/storage";

// Course setup for instructors (FR-005, FR-006). Callers check that the
// instructor teaches the course before calling anything here (NFR-08).

export async function getCourseSetup(courseId: string) {
  return db.course.findUnique({
    where: { id: courseId },
    select: {
      id: true,
      code: true,
      title: true,
      term: true,
      sections: {
        orderBy: { name: "asc" },
        select: {
          id: true,
          name: true,
          enrollments: {
            orderBy: { user: { name: "asc" } },
            select: { user: { select: { id: true, name: true, email: true } } },
          },
        },
      },
    },
  });
}

export type CourseInput = { code: string; title: string; term: string; sections: string[] };

/** Checks the "create course" form. Returns the cleaned input or an error message. */
export function validateCourseInput(raw: {
  code: string;
  title: string;
  term: string;
  sections: string;
}): { ok: true; input: CourseInput } | { ok: false; error: string } {
  const code = raw.code.toUpperCase().replace(/\s+/g, " ").trim();
  const title = raw.title.trim();
  const term = raw.term.trim();
  if (!/^[A-Z]{2,5} ?\d{3,4}[A-Z]?$/.test(code)) {
    return { ok: false, error: 'Enter a course code such as "CSC 3324".' };
  }
  if (title.length < 3 || title.length > 120) {
    return { ok: false, error: "Enter a course title of 3 to 120 characters." };
  }
  if (term.length < 3 || term.length > 40) {
    return { ok: false, error: 'Enter a term such as "Fall 2026".' };
  }
  const sections = cleanSectionNames(raw.sections);
  if (sections.length === 0) return { ok: false, error: "Define at least one section." };
  if (sections.length > 12) return { ok: false, error: "A course can have at most 12 sections." };
  return { ok: true, input: { code, title, term, sections } };
}

/** "A, B" → ["Section A", "Section B"]; duplicates and blanks removed. */
export function cleanSectionNames(text: string): string[] {
  const names: string[] = [];
  for (const part of text.split(/[,\n;]/)) {
    let name = part.trim().replace(/\s+/g, " ").slice(0, 40);
    if (name === "") continue;
    if (!/^section\b/i.test(name)) name = `Section ${name}`;
    name = name.replace(/^section/i, "Section");
    if (!names.some((existing) => sameSectionName(existing, name))) names.push(name);
  }
  return names;
}

export async function createCourse(instructorId: string, input: CourseInput) {
  const existing = await db.course.findUnique({ where: { code: input.code }, select: { id: true } });
  if (existing) return { ok: false as const, error: `A course with the code ${input.code} already exists.` };
  const course = await db.course.create({
    data: {
      code: input.code,
      title: input.title,
      term: input.term,
      instructors: { create: { userId: instructorId } },
      sections: { create: input.sections.map((name) => ({ name })) },
    },
    select: { id: true },
  });
  return { ok: true as const, courseId: course.id };
}

export type DeleteCourseResult = { ok: true; code: string } | { ok: false; error: string };

/**
 * Deletes a course the instructor teaches, with everything in it (sections,
 * concepts, materials and their files, questions, assessments, assignments,
 * insights, chat), once its code has been typed to confirm.
 *
 * A course with enrolled students is never deleted: their scores, answers
 * and grades would go with it. The check and the delete are one conditional
 * write, so a roster imported at the same moment cannot slip through.
 */
export async function deleteCourse(
  instructorId: string,
  courseId: string,
  confirmation: string
): Promise<DeleteCourseResult> {
  const course = await db.course.findFirst({
    where: { id: courseId, instructors: { some: { userId: instructorId } } },
    select: { code: true, materials: { select: { storagePath: true } } },
  });
  if (!course) return { ok: false, error: "Course not found." };
  if (confirmation.trim().toUpperCase() !== course.code.toUpperCase()) {
    return { ok: false, error: `Type the course code, ${course.code}, to confirm.` };
  }
  const students = await db.enrollment.count({ where: { section: { courseId } } });
  if (students > 0) return { ok: false, error: withStudentsMessage(students) };

  const deleted = await db.course.deleteMany({
    where: {
      id: courseId,
      instructors: { some: { userId: instructorId } },
      sections: { none: { enrollments: { some: {} } } },
    },
  });
  if (deleted.count === 0) {
    return { ok: false, error: "Students were enrolled meanwhile; the course was not deleted." };
  }
  // The database rows are gone; now their files. A file that cannot be
  // removed is left behind rather than failing the delete.
  await Promise.all(course.materials.map((m) => removeStored(m.storagePath).catch(() => undefined)));
  return { ok: true, code: course.code };
}

export function withStudentsMessage(students: number): string {
  return `This course has ${students} enrolled student${students === 1 ? "" : "s"}. A course with students cannot be deleted, so their work and grades are never lost.`;
}

export type RosterResult = {
  enrolled: number;
  createdAccounts: number;
  alreadyEnrolled: number;
  problems: string[];
};

/**
 * Enrolls the roster rows in a course. Rows without a section go to
 * `defaultSectionId`. New emails get a student account, which is what lets
 * them sign in (FR-002: roles come from authorized account records).
 */
export async function importRoster(
  courseId: string,
  defaultSectionId: string,
  rows: RosterRow[]
): Promise<RosterResult> {
  const sections = await db.section.findMany({
    where: { courseId },
    select: { id: true, name: true },
  });
  const result: RosterResult = { enrolled: 0, createdAccounts: 0, alreadyEnrolled: 0, problems: [] };
  if (!sections.some((s) => s.id === defaultSectionId)) {
    result.problems.push("Choose a section of this course.");
    return result;
  }

  for (const row of rows) {
    const section = row.section
      ? sections.find((s) => sameSectionName(s.name, row.section!))
      : sections.find((s) => s.id === defaultSectionId);
    if (!section) {
      result.problems.push(`Line ${row.line}: this course has no section "${row.section}".`);
      continue;
    }

    let user = await db.user.findUnique({
      where: { email: row.email },
      select: { id: true, role: true },
    });
    if (user && user.role !== "STUDENT") {
      result.problems.push(`Line ${row.line}: ${row.email} is an instructor account.`);
      continue;
    }
    if (!user) {
      user = await db.user.create({
        data: { email: row.email, name: row.name, role: "STUDENT" },
        select: { id: true, role: true },
      });
      result.createdAccounts += 1;
    }

    const current = await db.enrollment.findFirst({
      where: { userId: user.id, section: { courseId } },
      select: { sectionId: true, section: { select: { name: true } } },
    });
    if (current?.sectionId === section.id) {
      result.alreadyEnrolled += 1;
      continue;
    }
    if (current) {
      result.problems.push(
        `Line ${row.line}: ${row.email} is already in ${current.section.name} of this course.`
      );
      continue;
    }
    await db.enrollment.create({ data: { sectionId: section.id, userId: user.id } });
    result.enrolled += 1;
  }
  return result;
}

export function rosterSummary(result: RosterResult): string {
  const parts = [
    `${result.enrolled} student${result.enrolled === 1 ? "" : "s"} enrolled`,
    `${result.createdAccounts} new account${result.createdAccounts === 1 ? "" : "s"}`,
  ];
  if (result.alreadyEnrolled > 0) parts.push(`${result.alreadyEnrolled} already enrolled`);
  return `${parts.join(", ")}.`;
}
