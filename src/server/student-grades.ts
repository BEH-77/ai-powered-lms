import type { releasedAssessmentsFor } from "@/server/assessments";
import type { StudentAssignmentRow } from "@/server/submissions";

/** Combine student-visible assignment and assessment results by release time. */
export function releasedGradeRows(
  assignments: StudentAssignmentRow[],
  assessments: Awaited<ReturnType<typeof releasedAssessmentsFor>>
) {
  return [
    ...assignments.flatMap((row) => row.releasedAt && row.score !== null ? [{
      title: row.title,
      course: row.courseTitle,
      releasedAt: row.releasedAt,
      score: `${row.score} / ${row.points}`,
      href: `/student/assignments?open=${row.id}`,
    }] : []),
    ...assessments.map((row) => ({
      title: row.title,
      course: row.courseTitle,
      releasedAt: row.releasedAt,
      score: row.percent === null ? "See result" : `${row.percent}%`,
      href: `/student/assessments/${row.id}`,
    })),
  ].sort((a, b) => b.releasedAt.getTime() - a.releasedAt.getTime() || a.href.localeCompare(b.href));
}
