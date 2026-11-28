import { notFound } from "next/navigation";
import { requireEnrollment } from "@/lib/authz";
import { points } from "@/lib/lms";
import { routeId } from "@/server/actions";
import { studentAssignments } from "@/server/repositories/assignments";
import { courseDetails, listModules, listResources, type Resource } from "@/server/repositories/courses";
import { AssignmentRows } from "@/components/shared/lms";
import { DetailList, RowText, Stack, Subheading, Text } from "@/components/shared/layout";
import { Card, PageHeader, Pill, RowLink } from "@/components/shared/ui";

export default async function Course({ params }: { params: Promise<{ courseId: string }> }) {
  const course = routeId((await params).courseId);
  const { enrollment, user } = await requireEnrollment(course);
  const [details, modules, resources, assignments] = await Promise.all([
    courseDetails(course), listModules(course), listResources(course), studentAssignments(user.id, course),
  ]);
  if (!details) notFound();

  return <>
    <PageHeader title={details.title} subtitle={`${details.code} · ${details.semester} ${details.year} · Section ${details.section}`} back={{ href: "/student/courses", label: "My courses" }} />
    <Stack>
      <Card title="Course overview"><DetailList items={[
        { label: "Instructor", value: details.teacher_name },
        { label: "Credits", value: details.credits },
        { label: "Seat", value: enrollment.seat_number },
        { label: "Reported final grade", value: enrollment.final_grade === null ? "Pending" : `${points(enrollment.final_grade)}%` },
        ...(details.description ? [{ label: "Description", value: details.description }] : []),
      ]} /></Card>
      {modules.map((module) => <section id={`module-${module.module_id}`} key={module.module_id}><Card title={module.title}><Stack gap="sm">
        <Subheading>Study resources</Subheading>
        <Resources data={resources.filter((row) => row.module_id === module.module_id)} course={course} />
        <Subheading divider>Assignments</Subheading>
        <AssignmentRows assignments={assignments.filter((row) => row.module_id === module.module_id)} area="student" />
      </Stack></Card></section>)}
      <Card title="Course-wide resources"><Resources data={resources.filter((row) => row.module_id === null)} course={course} /></Card>
      <Card title="Assignments outside modules"><AssignmentRows assignments={assignments.filter((row) => row.module_id === null)} area="student" /></Card>
    </Stack>
  </>;
}

function Resources({ data, course }: { data: Resource[]; course: number }) {
  if (!data.length) return <Text tone="muted">No resources in this section.</Text>;
  return <ul>{data.map((resource) => <li key={resource.resource_id}>
    <RowLink href={`/student/courses/${course}/materials/${resource.resource_id}`}>
      <RowText title={resource.title} detail={resource.description} /><Pill>{resource.type}</Pill>
    </RowLink>
  </li>)}</ul>;
}
