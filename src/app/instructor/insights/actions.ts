"use server";

import { redirect } from "next/navigation";
import { requireCourseInstructor } from "@/lib/authz";
import { field, withFlash } from "@/lib/flash";
import { annotateInsight, generateInsights, reviewInsight } from "@/server/insights";

/** The insights page with the filters the instructor had chosen. */
function pageFor(formData: FormData): string {
  const params = new URLSearchParams({ course: field(formData, "courseId") });
  for (const name of ["section", "assessment"]) {
    const value = field(formData, name);
    if (value) params.set(name, value);
  }
  return `/instructor/insights?${params.toString()}`;
}

/** FR-036: look for recurring gaps in the course's responses. */
export async function generateInsightsAction(formData: FormData) {
  const courseId = field(formData, "courseId");
  await requireCourseInstructor(courseId);
  const result = await generateInsights(courseId);
  redirect(
    withFlash(pageFor(formData), result.ok ? { notice: result.message } : { error: result.error })
  );
}

/** FR-037: accept, dismiss or reopen an insight. */
export async function reviewInsightAction(formData: FormData) {
  const courseId = field(formData, "courseId");
  const user = await requireCourseInstructor(courseId);
  const decision = field(formData, "decision");
  const result =
    decision === "ACCEPTED" || decision === "DISMISSED" || decision === "PROPOSED"
      ? await reviewInsight(courseId, field(formData, "insightId"), user.id, decision)
      : { ok: false as const, error: "Choose accept or dismiss." };
  redirect(
    withFlash(pageFor(formData), result.ok ? { notice: result.message } : { error: result.error })
  );
}

/** FR-037: save the instructor's note on an insight. */
export async function annotateInsightAction(formData: FormData) {
  const courseId = field(formData, "courseId");
  await requireCourseInstructor(courseId);
  const result = await annotateInsight(courseId, field(formData, "insightId"), field(formData, "note"));
  redirect(
    withFlash(pageFor(formData), result.ok ? { notice: result.message } : { error: result.error })
  );
}
