"use server";

import { redirect } from "next/navigation";
import { parseTarget } from "@/lib/assigned-practice";
import { requireCourseInstructor } from "@/lib/authz";
import { field, withFlash } from "@/lib/flash";
import { assignPractice, withdrawAssigned } from "@/server/assigned-practice";

/** The students page with the course, section and student the instructor had open. */
function pageFor(formData: FormData): string {
  const params = new URLSearchParams({ course: field(formData, "courseId") });
  for (const name of ["section", "student"]) {
    const value = field(formData, name);
    if (value) params.set(name, value);
  }
  return `/instructor/students?${params.toString()}`;
}

/** FR-041: give a concept practice set and / or a feedback note to a student or a section. */
export async function assignPracticeAction(formData: FormData) {
  const courseId = field(formData, "courseId");
  const user = await requireCourseInstructor(courseId);
  const result = await assignPractice(courseId, user.id, {
    target: parseTarget(field(formData, "target")),
    conceptId: field(formData, "conceptId") || null,
    note: field(formData, "note"),
  });
  redirect(
    withFlash(pageFor(formData), result.ok ? { notice: result.message } : { error: result.error })
  );
}

/** Takes back assigned practice or a note. */
export async function withdrawAssignedAction(formData: FormData) {
  const courseId = field(formData, "courseId");
  await requireCourseInstructor(courseId);
  const result = await withdrawAssigned(courseId, field(formData, "assignedId"));
  redirect(
    withFlash(pageFor(formData), result.ok ? { notice: result.message } : { error: result.error })
  );
}
