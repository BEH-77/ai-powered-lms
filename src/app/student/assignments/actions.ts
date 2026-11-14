"use server";

import { redirect } from "next/navigation";
import { BOOK_PAGE_FIELD, type AutosaveResult } from "@/lib/book";
import type { HelpState } from "@/lib/ai/guidance";
import { requireRole } from "@/lib/authz";
import { field, withFlash } from "@/lib/flash";
import type { AskAiState } from "@/components/shared/ask-ai";
import { askTutor } from "@/server/ai-tutor";
import { toAskAiState } from "@/lib/ai/ask-ai-state";
import type { AnswerInput } from "@/lib/submissions";
import {
  askAssignmentHelp,
  requestAssignmentHint,
  saveSubmission,
} from "@/server/submissions";

/** The assignment page; `bookPage` reopens the answer book where the student was. */
function pageOf(assignmentId: string, formData?: FormData): string {
  const page = Number(formData?.get(BOOK_PAGE_FIELD));
  const keep = Number.isInteger(page) && page > 0 ? `&page=${page}` : "";
  return `/student/assignments?open=${assignmentId}${keep}`;
}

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
    withFlash(pageOf(assignmentId, formData), result.ok ? { notice: result.message } : { error: result.error })
  );
}

/**
 * Autosave from the answer book on every page turn: the same draft save as
 * "Save draft" (a submitted assignment stays submitted), without leaving the page.
 */
export async function autosaveDraftAction(formData: FormData): Promise<AutosaveResult> {
  const user = await requireRole("STUDENT");
  const assignmentId = field(formData, "assignmentId");
  const result = await saveSubmission(user.id, assignmentId, readAnswers(formData), { submit: false });
  return result.ok ? { ok: true, savedAt: new Date().toISOString() } : { ok: false, error: result.error };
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
    if (!saved.ok) redirect(withFlash(pageOf(assignmentId, formData), { error: saved.error }));
  }
  const result = await requestAssignmentHint(user.id, assignmentId, questionId);
  redirect(
    withFlash(pageOf(assignmentId, formData), result.ok ? { notice: result.message } : { error: result.error })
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

/** "Ask AI" on an assignment: enrolled student, tutor turned on, before the deadline. */
export async function askAiAssignmentAction(previous: AskAiState, formData: FormData): Promise<AskAiState> {
  const user = await requireRole("STUDENT");
  const result = await askTutor(
    user.id,
    {
      kind: "assignment",
      assignmentId: field(formData, "assignmentId"),
      questionId: field(formData, "aboutQuestionId"),
    },
    field(formData, "message")
  );
  return toAskAiState(previous, result);
}
