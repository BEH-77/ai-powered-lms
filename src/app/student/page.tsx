import type { Metadata } from "next";
import { BookOpen, CalendarDays, ClipboardCheck } from "lucide-react";
import { requireRole } from "@/lib/authz";
import { greeting } from "@/lib/dates";
import { utcTimestamp } from "@/lib/lms";
import { DashboardMetrics } from "@/components/shared/dashboard";
import { AssignmentRows, OfferingRows } from "@/components/shared/lms";
import { Split, Stack, TextLink } from "@/components/shared/layout";
import { Card, LinkButton, PageHeader } from "@/components/shared/ui";
import { assignmentAvailability } from "@/lib/assignment-availability";
import { listCourses } from "@/server/repositories/courses";
import { studentAssignments } from "@/server/repositories/assignments";

export const metadata: Metadata = { title: "Dashboard · Schola" };

export default async function StudentHome() {
  const user = await requireRole("STUDENT");
  const [courses, assignments] = await Promise.all([listCourses(user.id, "student"), studentAssignments(user.id)]);
  const now = new Date();
  const today = utcTimestamp(now);
  const upcoming = assignments.filter((row) => assignmentAvailability(row, today) === "working").reverse();
  const recent = assignments.filter((row) => row.submitted_at !== null)
    .sort((a, b) => (b.submitted_at ?? "").localeCompare(a.submitted_at ?? ""));
  const pending = recent.filter((row) => row.submission_status === "Submitted").length;
  const next = upcoming[0];
  return <>
    <PageHeader title={`${greeting(now)}, ${user.name.split(" ")[0]}`}
      subtitle={next ? `Up next · ${next.title}` : "Review your progress and revisit questions from your courses."}
      photo="studentHome"
      actions={<LinkButton variant="outline" href={next ? `/student/assignments?open=${next.assign_id}` : "/student/progress"}>{next ? "Open next assignment" : "View learning progress"}</LinkButton>} />
    <Stack gap="lg">
      <DashboardMetrics items={[
        { label: "Assignments due", value: upcoming.length, supporting: "Open assessments", href: "/student/assignments", icon: CalendarDays },
        { label: "Awaiting review", value: pending, supporting: "Submitted to your instructors", href: "/student/grades", icon: ClipboardCheck },
        { label: "Course offerings", value: courses.length, supporting: "Modules and study resources", href: "/student/courses", icon: BookOpen },
      ]} />
      <Split ratio="even">
        <Card title="Upcoming deadlines" action={<TextLink href="/student/assignments">All assignments</TextLink>}>
          <AssignmentRows assignments={upcoming.slice(0, 5)} area="student" />
        </Card>
        <Card title="Recent submissions" action={<TextLink href="/student/grades">All grades</TextLink>}>
          <AssignmentRows assignments={recent.slice(0, 4)} area="student" />
        </Card>
      </Split>
      <Card title="My courses" action={<TextLink href="/student/courses">Course list</TextLink>}><OfferingRows courses={courses} area="student" /></Card>
    </Stack>
  </>;
}
