"use server";

import { redirect } from "next/navigation";
import { requireCourseInstructor } from "@/lib/authz";
import { field, withFlash } from "@/lib/flash";
import type { CorrectionInput } from "@/lib/grading";
import {
  draftGrades,
  releaseGrades,
  reopenCorrection,
  saveCorrection,
  summarizeAnswer,
  type Result,
} from "@/server/grading";

function pageOf(assignmentId: string, submissionId?: string) {
  const page = `/instructor/grading/${assignmentId}`;
  return submissionId ? `${page}?s=${submissionId}` : page;
}

function flash(result: Result) {
  return result.ok ? { notice: result.message } : { error: result.error };
}

/** FR-049: draft corrections for the submissions that have none (or redo the unapproved ones). */
export async function draftGradesAction(formData: FormData) {
  const courseId = field(formData, "courseId");
  await requireCourseInstructor(courseId);
  const assignmentId = field(formData, "assignmentId");
  const result = await draftGrades(courseId, assignmentId, {
    redraft: field(formData, "redraft") === "1",
  });
  redirect(withFlash(pageOf(assignmentId), flash(result)));
}

function readCorrections(formData: FormData): CorrectionInput[] {
  return formData.getAll("questionId").map((value) => {
    const questionId = String(value);
    return {
      questionId,
      points: field(formData, `points-${questionId}`),
      comment: field(formData, `comment-${questionId}`),
    };
  });
}

async function save(formData: FormData, approve: boolean) {
  const courseId = field(formData, "courseId");
  const user = await requireCourseInstructor(courseId);
  const assignmentId = field(formData, "assignmentId");
  const submissionId = field(formData, "submissionId");
  const result = await saveCorrection(
    courseId,
    assignmentId,
    submissionId,
    user.id,
    readCorrections(formData),
    { approve }
  );
  // After an approval the page moves on to the next draft.
  const next = result.ok && approve ? pageOf(assignmentId) : pageOf(assignmentId, submissionId);
  redirect(withFlash(next, flash(result)));
}

/** FR-052: keep the revised scores and comments; the correction stays a draft. */
export async function saveCorrectionAction(formData: FormData) {
  await save(formData, false);
}

/** FR-052, FR-053, NFR-13: approve the correction with the instructor's final scores. */
export async function approveCorrectionAction(formData: FormData) {
  await save(formData, true);
}

export async function reopenCorrectionAction(formData: FormData) {
  const courseId = field(formData, "courseId");
  await requireCourseInstructor(courseId);
  const assignmentId = field(formData, "assignmentId");
  const submissionId = field(formData, "submissionId");
  const result = await reopenCorrection(courseId, assignmentId, submissionId);
  redirect(withFlash(pageOf(assignmentId, submissionId), flash(result)));
}

/** FR-055: release the approved corrections of the assignment; drafts stay private (FR-054). */
export async function releaseGradesAction(formData: FormData) {
  const courseId = field(formData, "courseId");
  const user = await requireCourseInstructor(courseId);
  const assignmentId = field(formData, "assignmentId");
  const result = await releaseGrades(courseId, assignmentId, user.id);
  redirect(withFlash(`/instructor/grading/${assignmentId}/release`, flash(result)));
}

/** FR-051: a concise summary of one answer. */
export async function summarizeAnswerAction(formData: FormData) {
  const courseId = field(formData, "courseId");
  await requireCourseInstructor(courseId);
  const assignmentId = field(formData, "assignmentId");
  const submissionId = field(formData, "submissionId");
  const result = await summarizeAnswer(
    courseId,
    assignmentId,
    submissionId,
    field(formData, "questionId")
  );
  redirect(withFlash(pageOf(assignmentId, submissionId), flash(result)));
}
