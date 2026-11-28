import type { Metadata } from "next";
import { requireRole } from "@/lib/authz";
import { greeting } from "@/lib/dates";
import { utcTimestamp } from "@/lib/lms";
import { AssignmentRows, OfferingRows } from "@/components/shared/lms";
import { Split, Stack, TextLink } from "@/components/shared/layout";
import { Card, PageHeader } from "@/components/shared/ui";
import { isAssignmentOpen } from "@/server/assignments";
import { listCourses } from "@/server/repositories/courses";
import { studentAssignments } from "@/server/repositories/assignments";

export const metadata: Metadata = { title: "Dashboard · Schola" };

export default async function StudentHome() {
  const user = await requireRole("STUDENT");
  const [courses, assignments] = await Promise.all([listCourses(user.id, "student"), studentAssignments(user.id)]);
  const upcoming = assignments.filter((row) => row.submitted_at === null && isAssignmentOpen(row, utcTimestamp())).reverse();
  const graded = assignments.filter((row) => row.submission_status === "Graded")
    .sort((a, b) => (b.submitted_at ?? "").localeCompare(a.submitted_at ?? ""));
  return <>
    <PageHeader title={`${greeting(new Date())}, ${user.name.split(" ")[0]}`} subtitle="Keep up with your courses and assignments" photo="studentHome" meta={`${courses.length} course offerings · ${upcoming.length} assignments due`} />
    <Stack>
      <Split>
        <Card title="Recent grades" action={<TextLink href="/student/grades">All grades</TextLink>}>
          <AssignmentRows assignments={graded.slice(0, 4)} area="student" />
        </Card>
        <Card title="Assignment deadlines" action={<TextLink href="/student/assignments">All assignments</TextLink>}>
          <AssignmentRows assignments={upcoming.slice(0, 5)} area="student" />
        </Card>
      </Split>
      <Card title="My courses"><OfferingRows courses={courses} area="student" /></Card>
    </Stack>
  </>;
}
