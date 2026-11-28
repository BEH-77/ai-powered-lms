import { requireRole } from "@/lib/authz";
import { listCourses } from "@/server/repositories/courses";
import { RowText } from "@/components/shared/layout";
import { Card, PageHeader, RowLink } from "@/components/shared/ui";

export default async function Insights() {
  const { id } = await requireRole("INSTRUCTOR");
  const courses = await listCourses(id, "teacher");
  return <>
    <PageHeader title="Class insights" subtitle="Explore performance snapshots and student hint usage" />
    <Card title="My courses"><ul>{courses.map((course) => <li key={course.course_id}>
      <RowLink href={`/instructor/courses/${course.course_id}/insights`}>
        <RowText title={course.title} detail={`${course.code} · ${course.semester} ${course.year} · Section ${course.section}`} />
      </RowLink>
    </li>)}</ul></Card>
  </>;
}
