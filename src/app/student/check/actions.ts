"use server";

import { redirect } from "next/navigation";
import { requireEnrollment, requireRole } from "@/lib/authz";
import { field, withFlash } from "@/lib/flash";
import { startCheck, submitCheckAnswer } from "@/server/checks";

/** FR-016: start an understanding check on the selected concepts. */
export async function startCheckAction(formData: FormData) {
  const courseId = field(formData, "courseId");
  const { user } = await requireEnrollment(courseId);
  const conceptIds = formData.getAll("conceptId").map(String);
  const result = await startCheck(user.id, courseId, conceptIds);
  if (!result.ok) {
    redirect(withFlash(`/student/courses/${courseId}/check`, { error: result.error }));
  }
  redirect(`/student/check/${result.sessionId}`);
}

/** FR-018: submit the explanation for the current question of a check. */
export async function submitCheckAnswerAction(formData: FormData) {
  const user = await requireRole("STUDENT");
  const sessionId = field(formData, "sessionId");
  const result = await submitCheckAnswer(user.id, sessionId, field(formData, "answer"));
  const page = `/student/check/${sessionId}`;
  redirect(result.ok ? page : withFlash(page, { error: result.error }));
}
