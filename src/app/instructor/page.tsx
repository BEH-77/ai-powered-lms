import type { Metadata } from "next";
import { BarChart3, BookOpen, ClipboardCheck } from "lucide-react";
import { requireRole } from "@/lib/authz";
import { DashboardMetrics } from "@/components/shared/dashboard";
import { OfferingRows } from "@/components/shared/lms";
import { RowText, Split, Stack, Text, TextLink } from "@/components/shared/layout";
import { Card, EmptyState, LinkButton, PageHeader, Pill, RowLink } from "@/components/shared/ui";
import { listCourses } from "@/server/repositories/courses";
import { pendingReview } from "@/server/repositories/submissions";

export const metadata: Metadata = { title: "Dashboard · Schola" };

export default async function InstructorHome() {
  const user = await requireRole("INSTRUCTOR");
  const [courses, queue] = await Promise.all([listCourses(user.id, "teacher"), pendingReview(user.id)]);
  const pending = queue.reduce((total, row) => total + row.pending, 0);
  return <>
    <PageHeader title={`Welcome back, ${user.name}`}
      subtitle={pending ? `${pending} ${pending === 1 ? "submission needs" : "submissions need"} your review.` : "Manage your coursework and see how your classes are progressing."}
      photo="instructorHome"
      actions={<LinkButton variant="outline" href={pending ? "/instructor/grading" : "/instructor/courses"}>{pending ? "Open review queue" : "Manage courses"}</LinkButton>} />
    <Stack gap="lg">
      <DashboardMetrics items={[
        { label: "Awaiting review", value: pending, supporting: "Submitted student work", href: "/instructor/grading", icon: ClipboardCheck },
        { label: "Course offerings", value: courses.length, supporting: "Rosters, modules and materials", href: "/instructor/courses", icon: BookOpen },
        { label: "Analytics scopes", value: 4, supporting: "Performance snapshots and hint usage", href: "/instructor/insights", icon: BarChart3 },
      ]} />
      <Split>
        <Card title="Grade review" action={<TextLink href="/instructor/grading">Review queue</TextLink>}>
          {queue.length ? <ul>{queue.slice(0, 8).map((item) => <li key={item.assign_id}>
            <RowLink href={`/instructor/grading/${item.assign_id}`}>
              <RowText title={item.title} detail={item.code} /><Pill tone="amber">{item.pending} pending</Pill>
            </RowLink>
          </li>)}</ul> : <EmptyState title="Nothing needs review" />}
        </Card>
        <Card title="Teaching tools">
          <Stack gap="sm">
            <RowLink href="/instructor/assignments"><RowText title="Manage assignments" detail="Prepare and publish coursework" /></RowLink>
            <RowLink href="/instructor/insights"><RowText title="Class insights" detail="Find questions students struggle with" /></RowLink>
            {courses[0] && <RowLink href={`/instructor/courses/${courses[0].course_id}/questions`}>
              <RowText title="Question bank" detail="Edit questions and author hints" />
            </RowLink>}
            {courses.length === 0 && <Text tone="muted">Add a course offering to open the question bank.</Text>}
          </Stack>
        </Card>
      </Split>
      <Card title="My courses" action={<TextLink href="/instructor/courses">Manage offerings</TextLink>}><OfferingRows courses={courses} area="instructor" /></Card>
    </Stack>
  </>;
}
