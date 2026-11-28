import { requireRole } from "@/lib/authz";
import { points } from "@/lib/lms";
import { listCourses } from "@/server/repositories/courses";
import { studentAssignments } from "@/server/repositories/assignments";
import { AssignmentRows, InfoRow } from "@/components/shared/lms";
import { Stack } from "@/components/shared/layout";
import { Card, PageHeader, Pill } from "@/components/shared/ui";

export default async function Grades() {
  const { id } = await requireRole("STUDENT");
  const [courses, rows] = await Promise.all([listCourses(id, "student"), studentAssignments(id)]);
  return <>
    <PageHeader title="Grades" subtitle="Scores determined by your instructors" />
    <Stack>
      <Card title="Final course grades">
        {courses.map((course) => <InfoRow key={course.course_id} title={course.title} detail={`${course.code} · Section ${course.section}`}>
          <Pill>{course.final_grade === null ? "Pending" : `${points(course.final_grade)}%`}</Pill>
        </InfoRow>)}
      </Card>
      <Card title="Graded assignments"><AssignmentRows assignments={rows.filter((row) => row.submission_status === "Graded")} area="student" /></Card>
      <Card title="Awaiting a grade"><AssignmentRows assignments={rows.filter((row) => row.submitted_at && row.submission_status !== "Graded")} area="student" /></Card>
    </Stack>
  </>;
}
