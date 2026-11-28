import type { Metadata } from "next";
import { requireRole } from "@/lib/authz";
import { OfferingRows } from "@/components/shared/lms";
import { RowText, Stack, TextLink } from "@/components/shared/layout";
import { Card, EmptyState, PageHeader, Pill, RowLink } from "@/components/shared/ui";
import { listCourses } from "@/server/repositories/courses";
import { pendingReview } from "@/server/repositories/submissions";

export const metadata: Metadata = { title: "Dashboard · Schola" };

export default async function InstructorHome() {
  const user = await requireRole("INSTRUCTOR");
  const [courses, queue] = await Promise.all([listCourses(user.id, "teacher"), pendingReview(user.id)]);
  const pending = queue.reduce((total, row) => total + row.pending, 0);
  return <>
    <PageHeader title={`Welcome back, ${user.name}`} subtitle="Courses, grading and class performance" photo="instructorHome" meta={`${courses.length} course offerings · ${pending} submissions to review`} />
    <Stack>
      <Card title="Grade review" action={<TextLink href="/instructor/grading">Review queue</TextLink>}>
        {queue.length ? <ul>{queue.slice(0, 8).map((item) => <li key={item.assign_id}>
          <RowLink href={`/instructor/grading/${item.assign_id}`}>
            <RowText title={item.title} detail={item.code} /><Pill tone="amber">{item.pending} pending</Pill>
          </RowLink>
        </li>)}</ul> : <EmptyState title="Nothing needs review" />}
      </Card>
      <Card title="My courses" action={<TextLink href="/instructor/courses">Manage offerings</TextLink>}>
        <OfferingRows courses={courses} area="instructor" />
      </Card>
    </Stack>
  </>;
}
