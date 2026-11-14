"use server";

import { redirect } from "next/navigation";
import type { HelpState } from "@/lib/ai/guidance";
import { requireEnrollment, requireRole } from "@/lib/authz";
import { field, withFlash } from "@/lib/flash";
import type { AskAiState } from "@/components/shared/ask-ai";
import { askTutor } from "@/server/ai-tutor";
import { toAskAiState } from "@/lib/ai/ask-ai-state";
import {
  askSchola,
  endPractice,
  requestHint,
  startPractice,
  submitPracticeAnswer,
} from "@/server/practice";

/** Start (or continue) practice on one concept of a course the student takes. */
export async function startPracticeAction(formData: FormData) {
  const courseId = field(formData, "courseId");
  const { user } = await requireEnrollment(courseId);
  const result = await startPractice(user.id, courseId, field(formData, "conceptId"));
  if (!result.ok) redirect(withFlash("/student/practice", { error: result.error }));
  redirect(`/student/practice/${result.sessionId}`);
}

/** FR-012, FR-023: submit an answer to the current practice question. */
export async function submitPracticeAnswerAction(formData: FormData) {
  const user = await requireRole("STUDENT");
  const sessionId = field(formData, "sessionId");
  const page = `/student/practice/${sessionId}`;
  const result = await submitPracticeAnswer(user.id, sessionId, {
    questionId: field(formData, "questionId"),
    answer: field(formData, "answer"),
    optionId: field(formData, "optionId"),
  });
  if (!result.ok) redirect(withFlash(page, { error: result.error }));
  // A closed question shows its explanation; otherwise the student tries again.
  redirect(result.closed ? `${page}?result=${result.attemptId}` : page);
}

/** FR-022: reveal the next instructor-approved hint for the current question. */
export async function requestHintAction(formData: FormData) {
  const user = await requireRole("STUDENT");
  const sessionId = field(formData, "sessionId");
  const page = `/student/practice/${sessionId}`;
  const result = await requestHint(user.id, sessionId, field(formData, "questionId"));
  redirect(result.ok ? page : withFlash(page, { error: result.error }));
}

export async function endPracticeAction(formData: FormData) {
  const user = await requireRole("STUDENT");
  const sessionId = field(formData, "sessionId");
  await endPractice(user.id, sessionId);
  redirect(`/student/practice/${sessionId}`);
}

/** FR-024: "Ask Schola" on the current practice question. Returns guidance, never the answer. */
export async function askScholaAction(_previous: HelpState, formData: FormData): Promise<HelpState> {
  const user = await requireRole("STUDENT");
  const message = field(formData, "prompt") || field(formData, "message");
  const result = await askSchola(user.id, field(formData, "sessionId"), message);
  if (!result.ok) return { error: result.error };
  return { asked: message, reply: result.text, refused: result.refused };
}

/** "Ask AI" on a practice session: the student's own session only. */
export async function askAiPracticeAction(previous: AskAiState, formData: FormData): Promise<AskAiState> {
  const user = await requireRole("STUDENT");
  const result = await askTutor(user.id, { kind: "practice", sessionId: field(formData, "sessionId") }, field(formData, "message"));
  return toAskAiState(previous, result);
}
