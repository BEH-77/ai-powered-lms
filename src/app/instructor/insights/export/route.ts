import { getCurrentUser } from "@/lib/authz";
import { teachesCourse } from "@/server/access";
import { courseStatsCsv } from "@/server/insights";

// FR-042: course-level concept and question statistics as a CSV file, for
// an instructor of that course only. The file contains no student names, and
// percentages for groups under five students are written as "hidden" (NFR-11).
export async function GET(request: Request) {
  const user = await getCurrentUser();
  if (!user || user.role !== "INSTRUCTOR") return new Response("Not found", { status: 404 });
  const courseId = new URL(request.url).searchParams.get("course") ?? "";
  if (!courseId || !(await teachesCourse(user.id, courseId))) {
    return new Response("Not found", { status: 404 });
  }
  const now = new Date();
  const csv = await courseStatsCsv(courseId, now);
  if (csv === null) return new Response("Not found", { status: 404 });
  // The byte-order mark makes spreadsheet programs read the file as UTF-8.
  return new Response(`﻿${csv}\r\n`, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="schola-course-statistics-${now
        .toISOString()
        .slice(0, 10)}.csv"`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
