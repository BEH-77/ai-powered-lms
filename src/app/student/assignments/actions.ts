"use server";

import { redirect } from "next/navigation";
import type { HelpState } from "@/lib/ai/guidance";
import { requireRole } from "@/lib/authz";
import { field, withFlash } from "@/lib/flash";
import type { AnswerInput } from "@/lib/submissions";
import {
  askAssignmentHelp,
  requestAssignmentHint,
  saveSubmission,
} from "@/server/submissions";

const pageOf = (assignmentId: string) => `/student/assignments?open=${assignmentId}`;

/** The answers as typed, one per question of the form. */
function readAnswers(formData: FormData): AnswerInput[] {
  return formData.getAll("questionId").map((value) => {
    const questionId = String(value);
    const text = formData.get(`answer-${questionId}`);
    return { questionId, text: typeof text === "string" ? text : "" };
  });
}

async function save(formData: FormData, submit: boolean) {
  const user = await requireRole("STUDENT");
  const assignmentId = field(formData, "assignmentId");
  const result = await saveSubmission(user.id, assignmentId, readAnswers(formData), { submit });
  redirect(
    withFlash(pageOf(assignmentId), result.ok ? { notice: result.message } : { error: result.error })
  );
}

/** Keeps the answers without submitting them. */
export async function saveDraftAction(formData: FormData) {
  await save(formData, false);
}

/** FR-048: submit the answers; accepted only before the deadline. */
export async function submitAssignmentAction(formData: FormData) {
  await save(formData, true);
}

/**
 * FR-022: reveal the next hint the instructor approved for one question.
 * What the student has typed so far is saved first, so asking for a hint
 * never loses work. The question comes as a bound argument: a button with
 * its own form action cannot also carry a name and value.
 */
export async function requestAssignmentHintAction(questionId: string, formData: FormData) {
  const user = await requireRole("STUDENT");
  const assignmentId = field(formData, "assignmentId");
  const answers = readAnswers(formData);
  if (answers.some((answer) => answer.text.trim() !== "")) {
    const saved = await saveSubmission(user.id, assignmentId, answers, { submit: false });
    if (!saved.ok) redirect(withFlash(pageOf(assignmentId), { error: saved.error }));
  }
  const result = await requestAssignmentHint(user.id, assignmentId, questionId);
  redirect(
    withFlash(pageOf(assignmentId), result.ok ? { notice: result.message } : { error: result.error })
  );
}

/** FR-024: "Ask Schola" on graded work — guidance only, never the answer. */
export async function askAssignmentHelpAction(
  _previous: HelpState,
  formData: FormData
): Promise<HelpState> {
  const user = await requireRole("STUDENT");
  const message = field(formData, "prompt") || field(formData, "message");
  const result = await askAssignmentHelp(user.id, field(formData, "assignmentId"), message);
  if (!result.ok) return { error: result.error };
  return { asked: message, reply: result.text, refused: result.refused };
}
