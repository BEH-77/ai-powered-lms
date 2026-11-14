"use server";

import { redirect } from "next/navigation";
import { requireCourseInstructor } from "@/lib/authz";
import { field, withFlash } from "@/lib/flash";
import { askCourse, clearCourseChat } from "@/server/course-assistant";

/** The assistant page, on the assignment the instructor was comparing. */
function pageOf(courseId: string, formData: FormData) {
  const page = `/instructor/courses/${courseId}/assistant`;
  const assignment = field(formData, "assignment");
  return assignment ? `${page}?assignment=${encodeURIComponent(assignment)}` : page;
}

/** FR-060: one question about the course, answered from its saved statistics and evidence. */
export async function askCourseAction(formData: FormData) {
  const courseId = field(formData, "courseId");
  const user = await requireCourseInstructor(courseId);
  const result = await askCourse(courseId, user.id, field(formData, "question"));
  redirect(withFlash(pageOf(courseId, formData), result.ok ? {} : { error: result.error }));
}

/** Removes the instructor's own conversation about this course. */
export async function clearCourseChatAction(formData: FormData) {
  const courseId = field(formData, "courseId");
  const user = await requireCourseInstructor(courseId);
  const result = await clearCourseChat(courseId, user.id);
  redirect(
    withFlash(pageOf(courseId, formData), result.ok ? { notice: result.message } : { error: result.error })
  );
}
