"use server";

import { redirect } from "next/navigation";
import { requireCourseInstructor, requireRole } from "@/lib/authz";
import { db } from "@/lib/db";
import { field, withFlash } from "@/lib/flash";
import { parseRoster, sameSectionName } from "@/lib/roster";
import {
  cleanSectionNames,
  createCourse,
  deleteCourse,
  importRoster,
  rosterSummary,
  validateCourseInput,
} from "@/server/course-setup";

const MAX_ROSTER_BYTES = 1_000_000;

/** FR-005: an instructor creates a course with one or more sections. */
export async function createCourseAction(formData: FormData) {
  const user = await requireRole("INSTRUCTOR");
  const checked = validateCourseInput({
    code: field(formData, "code"),
    title: field(formData, "title"),
    term: field(formData, "term"),
    sections: field(formData, "sections"),
  });
  if (!checked.ok) redirect(withFlash("/instructor/courses", { error: checked.error }));
  const created = await createCourse(user.id, checked.input);
  if (!created.ok) redirect(withFlash("/instructor/courses", { error: created.error }));
  redirect(
    withFlash(`/instructor/courses/${created.courseId}`, {
      notice: `${checked.input.code} created. Import the roster next.`,
    })
  );
}

/** FR-005: add a section to an existing course. */
export async function addSectionAction(formData: FormData) {
  const courseId = field(formData, "courseId");
  await requireCourseInstructor(courseId);
  const back = `/instructor/courses/${courseId}`;
  const [name] = cleanSectionNames(field(formData, "name"));
  if (!name) redirect(withFlash(back, { error: "Enter a section name, for example B." }));
  const existing = await db.section.findMany({ where: { courseId }, select: { name: true } });
  if (existing.some((s) => sameSectionName(s.name, name))) {
    redirect(withFlash(back, { error: `${name} already exists in this course.` }));
  }
  await db.section.create({ data: { courseId, name } });
  redirect(withFlash(back, { notice: `${name} added.` }));
}

/** FR-006: import a roster of students from a CSV file. */
export async function importRosterAction(formData: FormData) {
  const courseId = field(formData, "courseId");
  await requireCourseInstructor(courseId);
  const back = `/instructor/courses/${courseId}`;

  const file = formData.get("file");
  if (!(file instanceof File) || file.size === 0) {
    redirect(withFlash(back, { error: "Choose a CSV file to import." }));
  }
  if (file.size > MAX_ROSTER_BYTES) {
    redirect(withFlash(back, { error: "The roster file is larger than 1 MB." }));
  }
  const parsed = parseRoster(await file.text());
  if (parsed.rows.length === 0) {
    redirect(
      withFlash(back, { error: parsed.problems[0] ?? "No students were found in the file." })
    );
  }

  const result = await importRoster(courseId, field(formData, "sectionId"), parsed.rows);
  const problems = [...parsed.problems, ...result.problems];
  const shown = problems.slice(0, 4).join(" ");
  const more = problems.length > 4 ? ` (+${problems.length - 4} more)` : "";
  redirect(
    withFlash(back, {
      notice: rosterSummary(result),
      error: problems.length > 0 ? `Skipped ${problems.length}: ${shown}${more}` : undefined,
    })
  );
}

/** Deletes a course the instructor teaches (no enrolled students; code typed to confirm). */
export async function deleteCourseAction(formData: FormData) {
  const courseId = field(formData, "courseId");
  const user = await requireCourseInstructor(courseId);
  const result = await deleteCourse(user.id, courseId, field(formData, "confirm"));
  if (!result.ok) redirect(withFlash(`/instructor/courses/${courseId}`, { error: result.error }));
  redirect(withFlash("/instructor/courses", { notice: `${result.code} deleted.` }));
}
