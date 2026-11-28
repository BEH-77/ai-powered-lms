"use server";
import { requireRole } from "@/lib/authz";
import { saveAndRedirect } from "@/server/actions";
import { releaseGrade } from "@/server/submissions";

export async function releaseGradeAction(assignment: number, submission: number, form: FormData) {
  const { id } = await requireRole("INSTRUCTOR");
  await saveAndRedirect(`/instructor/grading/${assignment}?submission=${submission}`, "Instructor grade saved and visible to the student.", () =>
    releaseGrade(id, submission, assignment, form));
}
