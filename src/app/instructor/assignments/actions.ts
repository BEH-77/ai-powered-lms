"use server";
import { id } from "@/lib/lms";
import { requireRole } from "@/lib/authz";
import { saveAndRedirect } from "@/server/actions";
import { changeComposition, manageAssignment } from "@/server/assignments";

export async function assignmentAction(course: number | null, assignment: number | null, form: FormData) {
  const user = await requireRole("INSTRUCTOR");
  const back = assignment !== null ? `/instructor/assignments/${assignment}`
    : course !== null ? `/instructor/courses/${course}/assignments` : "/instructor/assignments";
  await saveAndRedirect(back, "Assignment saved.", async () => {
    const courseId = course ?? id(form.get("course"));
    return `/instructor/assignments/${await manageAssignment(user.id, courseId, assignment, form)}`;
  });
}

export async function compositionAction(assignment: number, form: FormData) {
  const user = await requireRole("INSTRUCTOR");
  await saveAndRedirect(`/instructor/assignments/${assignment}`, "Question order saved.", () => changeComposition(user.id, assignment, form));
}
