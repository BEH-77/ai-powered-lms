"use server";

import { redirect } from "next/navigation";
import type { QuestionInput } from "@/lib/assignments";
import { requireCourseInstructor } from "@/lib/authz";
import { fromLocalInput } from "@/lib/dates";
import { field, withFlash } from "@/lib/flash";
import { setAssignmentTutor } from "@/server/ai-tutor";
import {
  createAssignment,
  deleteDraft,
  publishAssignment,
  saveAssignment,
  unpublishAssignment,
  type AssignmentInput,
} from "@/server/assignments";

const LIST = "/instructor/assignments";
const pageOf = (assignmentId: string) => `${LIST}/${assignmentId}`;

/** FR-043: start a draft in one of the instructor's courses. */
export async function createAssignmentAction(formData: FormData) {
  const courseId = field(formData, "courseId");
  const user = await requireCourseInstructor(courseId);
  const result = await createAssignment(courseId, user.id, { title: field(formData, "title") });
  if (!result.ok) redirect(withFlash(`${LIST}?course=${courseId}`, { error: result.error }));
  redirect(withFlash(pageOf(result.assignmentId), { notice: result.message }));
}

/** The assignment form (WF-13) as the server functions expect it. */
function readForm(formData: FormData): AssignmentInput | { error: string } {
  const dueText = field(formData, "dueAt");
  const dueAt = dueText ? fromLocalInput(dueText) : null;
  if (dueText && !dueAt) return { error: "Enter the deadline as a date and a time." };

  const questions: QuestionInput[] = formData.getAll("questionId").map((value) => {
    const id = String(value);
    return {
      id,
      type: field(formData, `q-${id}-type`),
      prompt: field(formData, `q-${id}-prompt`),
      points: field(formData, `q-${id}-points`),
      hints: field(formData, `q-${id}-hints`),
      conceptId: field(formData, `q-${id}-concept`),
      remove: formData.get(`q-${id}-remove`) === "1",
    };
  });
  // The "Add a question" block; ignored while its text is empty.
  questions.push({
    id: null,
    type: field(formData, "new-type"),
    prompt: field(formData, "new-prompt"),
    points: field(formData, "new-points"),
    hints: field(formData, "new-hints"),
    conceptId: field(formData, "new-concept"),
  });

  return {
    title: field(formData, "title"),
    instructions: field(formData, "instructions"),
    dueAt,
    sectionId: field(formData, "sectionId"),
    questions,
    materialIds: formData.getAll("materialId").map(String),
    conceptIds: formData.getAll("conceptId").map(String),
  };
}

async function saveFromForm(formData: FormData) {
  const courseId = field(formData, "courseId");
  await requireCourseInstructor(courseId);
  const assignmentId = field(formData, "assignmentId");
  const input = readForm(formData);
  const result =
    "error" in input
      ? ({ ok: false, error: input.error } as const)
      : await saveAssignment(courseId, assignmentId, input);
  return { courseId, assignmentId, result };
}

/** FR-043, FR-044: save the draft with its questions, resources and concepts. */
export async function saveAssignmentAction(formData: FormData) {
  const { assignmentId, result } = await saveFromForm(formData);
  redirect(
    withFlash(pageOf(assignmentId), result.ok ? { notice: result.message } : { error: result.error })
  );
}

/** FR-043: save, then publish for the students of the section. */
export async function publishAssignmentAction(formData: FormData) {
  const { courseId, assignmentId, result } = await saveFromForm(formData);
  if (!result.ok) redirect(withFlash(pageOf(assignmentId), { error: result.error }));
  const published = await publishAssignment(courseId, assignmentId);
  redirect(
    withFlash(
      pageOf(assignmentId),
      published.ok
        ? { notice: published.message }
        : { notice: "Draft saved.", error: published.error }
    )
  );
}

export async function unpublishAssignmentAction(formData: FormData) {
  const courseId = field(formData, "courseId");
  await requireCourseInstructor(courseId);
  const assignmentId = field(formData, "assignmentId");
  const result = await unpublishAssignment(courseId, assignmentId);
  redirect(
    withFlash(pageOf(assignmentId), result.ok ? { notice: result.message } : { error: result.error })
  );
}

export async function deleteDraftAction(formData: FormData) {
  const courseId = field(formData, "courseId");
  await requireCourseInstructor(courseId);
  const assignmentId = field(formData, "assignmentId");
  const result = await deleteDraft(courseId, assignmentId);
  if (!result.ok) redirect(withFlash(pageOf(assignmentId), { error: result.error }));
  redirect(withFlash(LIST, { notice: result.message }));
}

/** "Ask AI" for students on this assignment: on or off (off by default). */
export async function setAssignmentTutorAction(formData: FormData) {
  const assignmentId = field(formData, "assignmentId");
  const user = await requireCourseInstructor(field(formData, "courseId"));
  const enabled = field(formData, "enabled") === "on";
  const back = `/instructor/assignments/${assignmentId}`;
  if (!(await setAssignmentTutor(user.id, assignmentId, enabled))) {
    redirect(withFlash(back, { error: "Assignment not found." }));
  }
  redirect(withFlash(back, { notice: enabled ? "Ask AI is on for this assignment." : "Ask AI is off for this assignment." }));
}
