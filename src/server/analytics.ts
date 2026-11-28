import { transaction } from "@/lib/db";
import { must } from "@/lib/lms";
import { ownedCourse } from "./repositories/courses";
import { saveSnapshots, snapshotTimestamp } from "./repositories/analytics";

export async function generateCourseSnapshots(teacher: number, course: number) {
  return transaction(async (client) => {
    must(await ownedCourse(teacher, course, client));
    const at = await snapshotTimestamp(client);
    for (const level of ["course", "assignment", "module", "question"] as const) {
      await saveSnapshots(client, teacher, course, level, at);
    }
    return at;
  });
}
