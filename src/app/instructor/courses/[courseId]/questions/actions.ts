"use server";

import { redirect } from "next/navigation";
import { requireCourseInstructor } from "@/lib/authz";
import { field, withFlash } from "@/lib/flash";
import {
  generateForConcept,
  reviewQuestion,
  updateQuestion,
  type Result,
} from "@/server/questions";

function pageOf(courseId: string, query = "") {
  return `/instructor/courses/${courseId}/questions${query}`;
}

function flash(result: Result) {
  return result.ok ? { notice: result.message } : { error: result.error };
}

/** FR-013: generate proposed questions for a concept. */
export async function generateQuestionsAction(formData: FormData) {
  const courseId = field(formData, "courseId");
  await requireCourseInstructor(courseId);
  const result = await generateForConcept(courseId, field(formData, "conceptId"));
  redirect(withFlash(pageOf(courseId, "?filter=PROPOSED"), flash(result)));
}

/** FR-015: approve or reject the selected question. */
export async function reviewQuestionAction(formData: FormData) {
  const courseId = field(formData, "courseId");
  const user = await requireCourseInstructor(courseId);
  const questionId = field(formData, "questionId");
  const filter = field(formData, "filter") || "PROPOSED";
  const decision = field(formData, "decision") === "APPROVED" ? "APPROVED" : "REJECTED";
  const result = await reviewQuestion(courseId, questionId, user.id, decision);
  // After a decision the queue moves on to its next question.
  const query = result.ok ? `?filter=${filter}` : `?filter=${filter}&q=${questionId}`;
  redirect(withFlash(pageOf(courseId, query), flash(result)));
}

/** FR-015: save an edited question, optionally approving it in the same step. */
export async function saveQuestionAction(formData: FormData) {
  const courseId = field(formData, "courseId");
  const user = await requireCourseInstructor(courseId);
  const questionId = field(formData, "questionId");
  const filter = field(formData, "filter") || "PROPOSED";
  const correct = field(formData, "correct");
  const options = formData
    .getAll("option")
    .map((value, index) => ({ text: String(value), isCorrect: String(index) === correct }))
    .filter((option) => option.text.trim() !== "" || option.isCorrect);

  const saved = await updateQuestion(courseId, questionId, {
    prompt: field(formData, "prompt"),
    difficulty: Number(field(formData, "difficulty")),
    modelAnswer: field(formData, "modelAnswer"),
    explanation: field(formData, "explanation"),
    options,
    hints: field(formData, "hints").split("\n"),
  });
  if (!saved.ok) {
    redirect(
      withFlash(pageOf(courseId, `?filter=${filter}&q=${questionId}&edit=1`), flash(saved))
    );
  }
  if (field(formData, "intent") === "approve") {
    const approved = await reviewQuestion(courseId, questionId, user.id, "APPROVED");
    redirect(withFlash(pageOf(courseId, `?filter=${filter}`), flash(approved)));
  }
  redirect(withFlash(pageOf(courseId, `?filter=${filter}&q=${questionId}`), flash(saved)));
}
