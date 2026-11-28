import { requireCourseInstructor } from "@/lib/authz";
import { routeId } from "@/server/actions";
import { listModules } from "@/server/repositories/courses";
import { teacherAssignments } from "@/server/repositories/assignments";
import { AssignmentEditor } from "@/components/shared/assignment-editor";
import { CourseTabs } from "@/components/shared/course-tabs";
import { AssignmentRows, type PageQuery } from "@/components/shared/lms";
import { Split, Stack } from "@/components/shared/layout";
import { Card, Flash, PageHeader } from "@/components/shared/ui";
import { assignmentAction } from "@/app/instructor/assignments/actions";

export default async function CourseAssignments({ params, searchParams }: { params: Promise<{ courseId: string }>; searchParams: PageQuery }) {
  const course = routeId((await params).courseId);
  const { id } = await requireCourseInstructor(course);
  const [assignments, modules, { notice, error }] = await Promise.all([teacherAssignments(id, course), listModules(course), searchParams]);
  return <>
    <PageHeader title="Course assignments" subtitle="Organize assignments by module" />
    <CourseTabs courseId={String(course)} current="assignments" />
    <Flash notice={notice} error={error} />
    <Split>
      <Stack>
        {modules.map((module) => <Card key={module.module_id} title={module.title}>
          <AssignmentRows assignments={assignments.filter((row) => row.module_id === module.module_id)} area="instructor" />
        </Card>)}
        <Card title="Unassigned"><AssignmentRows assignments={assignments.filter((row) => row.module_id === null)} area="instructor" /></Card>
      </Stack>
      <Card title="Create assignment"><AssignmentEditor action={assignmentAction.bind(null, course, null)} modules={modules} /></Card>
    </Split>
  </>;
}
