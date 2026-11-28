"use server";
import { requireRole } from "@/lib/authz";
import { saveAndRedirect } from "@/server/actions";
import { generateCourseSnapshots } from "@/server/analytics";

export async function snapshotAction(course: number) {
  const { id } = await requireRole("INSTRUCTOR");
  await saveAndRedirect(`/instructor/courses/${course}/insights`, "Performance snapshots saved.", async () => {
    await generateCourseSnapshots(id, course);
  });
}
