"use server";

import { redirect } from "next/navigation";
import { parseScores } from "@/lib/assessments";
import { requireCourseInstructor } from "@/lib/authz";
import { fromLocalInput } from "@/lib/dates";
import { field, withFlash } from "@/lib/flash";
import {
  createAssessment,
  importScores,
  releaseAssessment,
  saveQuestionMapping,
} from "@/server/assessments";

const MAX_SCORES_BYTES = 2_000_000;

function listPage(courseId: string) {
  return `/instructor/courses/${courseId}/assessments`;
}

export async function createAssessmentAction(formData: FormData) {
  const courseId = field(formData, "courseId");
  await requireCourseInstructor(courseId);
  const result = await createAssessment(courseId, {
    title: field(formData, "title"),
    sectionId: field(formData, "sectionId"),
    scheduledAt: fromLocalInput(field(formData, "scheduledAt")),
  });
  if (!result.ok) redirect(withFlash(listPage(courseId), { error: result.error }));
  redirect(
    withFlash(`${listPage(courseId)}/${result.assessmentId}`, { notice: result.message })
  );
}

/** FR-019: import question scores from a CSV file. */
export async function importScoresAction(formData: FormData) {
  const courseId = field(formData, "courseId");
  await requireCourseInstructor(courseId);
  const assessmentId = field(formData, "assessmentId");
  const page = `${listPage(courseId)}/${assessmentId}`;

  const file = formData.get("file");
  if (!(file instanceof File) || file.size === 0) {
    redirect(withFlash(page, { error: "Choose a CSV file with the scores." }));
  }
  if (file.size > MAX_SCORES_BYTES) {
    redirect(withFlash(page, { error: "The scores file is larger than 2 MB." }));
  }
  const result = await importScores(courseId, assessmentId, parseScores(await file.text()));
  if (!result.ok) redirect(withFlash(page, { error: result.error }));
  const shown = result.problems.slice(0, 4).join(" ");
  const more = result.problems.length > 4 ? ` (+${result.problems.length - 4} more)` : "";
  redirect(
    withFlash(page, {
      notice: `${result.message} Now map each question to a concept.`,
      error:
        result.problems.length > 0
          ? `Skipped ${result.problems.length}: ${shown}${more}`
          : undefined,
    })
  );
}

/** FR-019: map questions to concepts. */
export async function saveMappingAction(formData: FormData) {
  const courseId = field(formData, "courseId");
  await requireCourseInstructor(courseId);
  const assessmentId = field(formData, "assessmentId");
  const rows = formData.getAll("questionId").map((id) => ({
    questionId: String(id),
    conceptId: field(formData, `concept-${id}`) || null,
    maxPoints: Number(field(formData, `max-${id}`).replace(",", ".")),
  }));
  const result = await saveQuestionMapping(courseId, assessmentId, rows);
  redirect(
    withFlash(
      `${listPage(courseId)}/${assessmentId}`,
      result.ok ? { notice: result.message } : { error: result.error }
    )
  );
}

/** Release the results to the students of the section. */
export async function releaseAssessmentAction(formData: FormData) {
  const courseId = field(formData, "courseId");
  await requireCourseInstructor(courseId);
  const assessmentId = field(formData, "assessmentId");
  const result = await releaseAssessment(courseId, assessmentId);
  redirect(
    withFlash(
      `${listPage(courseId)}/${assessmentId}`,
      result.ok ? { notice: result.message } : { error: result.error }
    )
  );
}
