"use server";

import { redirect } from "next/navigation";
import { requireCourseInstructor } from "@/lib/authz";
import type { CriterionInput } from "@/lib/criteria";
import { field, withFlash } from "@/lib/flash";
import {
  continueCriteriaChat,
  saveRubric,
  sendCriteriaMessage,
  startCriteriaChat,
  type Result,
} from "@/server/criteria";

const pageOf = (assignmentId: string) => `/instructor/assignments/${assignmentId}/criteria`;

function back(assignmentId: string, result: Result): never {
  redirect(
    withFlash(pageOf(assignmentId), result.ok ? { notice: result.message } : { error: result.error })
  );
}

/** FR-045: start the saved conversation (from the assignment page or the criteria page). */
export async function startCriteriaAction(formData: FormData) {
  const courseId = field(formData, "courseId");
  await requireCourseInstructor(courseId);
  const assignmentId = field(formData, "assignmentId");
  back(assignmentId, await startCriteriaChat(courseId, assignmentId));
}

/** FR-045, FR-047, NFR-13: save the instructor's answer, then ask the next question. */
export async function sendCriteriaMessageAction(formData: FormData) {
  const courseId = field(formData, "courseId");
  const user = await requireCourseInstructor(courseId);
  const assignmentId = field(formData, "assignmentId");
  back(
    assignmentId,
    await sendCriteriaMessage(courseId, assignmentId, user.id, field(formData, "message"))
  );
}

export async function continueCriteriaAction(formData: FormData) {
  const courseId = field(formData, "courseId");
  await requireCourseInstructor(courseId);
  const assignmentId = field(formData, "assignmentId");
  back(assignmentId, await continueCriteriaChat(courseId, assignmentId));
}

/** FR-046: approve the rubric and the required concepts. */
export async function saveRubricAction(formData: FormData) {
  const courseId = field(formData, "courseId");
  const user = await requireCourseInstructor(courseId);
  const assignmentId = field(formData, "assignmentId");
  const rows = Math.min(20, Number(field(formData, "rows")) || 0);
  const criteria: CriterionInput[] = Array.from({ length: rows }, (_, index) => ({
    name: field(formData, `c-${index}-name`),
    weight: field(formData, `c-${index}-weight`),
    description: field(formData, `c-${index}-description`),
  }));
  back(
    assignmentId,
    await saveRubric(courseId, assignmentId, user.id, {
      criteria,
      requiredConceptIds: formData.getAll("requiredConceptId").map(String),
    })
  );
}
