"use server";
import { requireRole } from "@/lib/authz";
import { FormError } from "@/lib/lms";
import { saveAndRedirect } from "@/server/actions";
import { requestHint } from "@/server/hints";
import { handIn, saveAttempt } from "@/server/submissions";

export async function attemptAction(assignment: number, question: number, form: FormData) {
  const { id } = await requireRole("STUDENT");
  await saveAndRedirect(`/student/assignments?open=${assignment}&question=${question}`, "Attempt saved.", async () => {
    await saveAttempt(id, assignment, question, form);
  });
}

export async function handInAction(assignment: number) {
  const { id } = await requireRole("STUDENT");
  await saveAndRedirect(`/student/assignments?open=${assignment}`, "Assignment handed in.", () => handIn(id, assignment));
}

export async function hintAction(assignment: number, question: number, level: number) {
  const { id } = await requireRole("STUDENT");
  await saveAndRedirect(`/student/assignments?open=${assignment}&question=${question}`, "Hint revealed.", async () => {
    if (!Number.isInteger(level) || level < 1 || level > 3) throw new FormError("Choose a valid hint level.");
    await requestHint(id, assignment, question, level);
  });
}
