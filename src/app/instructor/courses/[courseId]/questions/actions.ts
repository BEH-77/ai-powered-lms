"use server";
import { requireCourseInstructor } from "@/lib/authz";
import { saveAndRedirect } from "@/server/actions";
import { manageQuestion } from "@/server/questions";
import { addAuthoringReply, draftHint, publishHint, rateHint, startAuthoring } from "@/server/hints";
import { must } from "@/lib/lms";
import { teacherQuestion } from "@/server/repositories/questions";
import { sessionFor } from "@/server/repositories/hints";

export async function questionAction(course: number, question: number | null, form: FormData) {
  const user = await requireCourseInstructor(course);
  const bank = `/instructor/courses/${course}/questions`;
  const back = question === null ? bank : `${bank}/${question}`;
  await saveAndRedirect(back, "Question saved.", async () => `${bank}/${await manageQuestion(user.id, question, form)}`);
}

export async function startHintAction(course: number, question: number) {
  const user = await requireCourseInstructor(course);
  const questionPath = `/instructor/courses/${course}/questions/${question}`;
  await saveAndRedirect(questionPath, "Authoring session started.", async () =>
    `${questionPath}/hints/${await startAuthoring(user.id, question)}`);
}

export async function hintSessionAction(
  course: number, question: number, session: number, operation: "reply" | "draft" | "approve", form: FormData,
) {
  const user = await requireCourseInstructor(course);
  const work = { reply: addAuthoringReply, draft: draftHint, approve: publishHint }[operation];
  const notice = { reply: "Guidance saved.", draft: "Draft ready for review.", approve: "Hint approved." }[operation];
  await saveAndRedirect(`/instructor/courses/${course}/questions/${question}/hints/${session}`, notice, async () => {
    must((await sessionFor(user.id, session))?.question_id === question);
    await work(user.id, session, form);
  });
}

export async function rateHintAction(course: number, question: number, hint: number, form: FormData) {
  const user = await requireCourseInstructor(course);
  await saveAndRedirect(`/instructor/courses/${course}/questions/${question}`, "Hint feedback saved.", async () => {
    must(await teacherQuestion(user.id, question));
    await rateHint(user.id, hint, form);
  });
}
