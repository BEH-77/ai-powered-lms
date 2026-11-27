import type { Metadata } from "next";
import { RowText, Stack } from "@/components/shared/layout";
import { Card, EmptyState, PageHeader, Pill, RowLink } from "@/components/shared/ui";
import { requireRole } from "@/lib/authz";
import { dateTime } from "@/lib/dates";
import { releasedAssessmentsFor } from "@/server/assessments";
import { releasedGradeRows } from "@/server/student-grades";
import { studentAssignments } from "@/server/submissions";

export const metadata: Metadata = { title: "Grades · Schola" };

export default async function StudentGradesPage() {
  const student = await requireRole("STUDENT");
  const [assignments, assessments] = await Promise.all([
    studentAssignments(student.id),
    releasedAssessmentsFor(student.id),
  ]);
  const grades = releasedGradeRows(assignments, assessments);
  const pending = assignments.flatMap(row => row.submittedAt && !row.releasedAt
    ? [{ id: row.id, title: row.title, course: row.courseTitle, submittedAt: row.submittedAt }]
    : []
  ).sort((a, b) => b.submittedAt.getTime() - a.submittedAt.getTime());

  return (
    <>
      <PageHeader title="Grades" subtitle="Your submitted assignments and results released by your instructors" />
      <Stack>
        <Card title="Released grades">
          {grades.length ? (
            <ol>
              {grades.map(grade => (
                <li key={grade.href}>
                  <RowLink href={grade.href}>
                    <RowText title={grade.title} detail={`${grade.course} · Released ${dateTime(grade.releasedAt)}`} />
                    <Pill tone="green">{grade.score}</Pill>
                  </RowLink>
                </li>
              ))}
            </ol>
          ) : (
            <EmptyState title="No grades released yet">Assignment, quiz, and exam results appear here when your instructor releases them.</EmptyState>
          )}
        </Card>
        {pending.length > 0 && (
          <Card title="Awaiting a grade">
            <ul>
              {pending.map(row => (
                <li key={row.id}>
                  <RowLink href={`/student/assignments?open=${row.id}`}>
                    <RowText title={row.title} detail={`${row.course} · Submitted ${dateTime(row.submittedAt)}`} />
                    <Pill tone="neutral">Submitted</Pill>
                  </RowLink>
                </li>
              ))}
            </ul>
          </Card>
        )}
      </Stack>
    </>
  );
}
