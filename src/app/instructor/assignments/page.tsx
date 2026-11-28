import { requireRole } from "@/lib/authz";
import { listCourses } from "@/server/repositories/courses";
import { teacherAssignments } from "@/server/repositories/assignments";
import { AssignmentEditor } from "@/components/shared/assignment-editor";
import { AssignmentRows, type PageQuery } from "@/components/shared/lms";
import { Split } from "@/components/shared/layout";
import { Card, Flash, PageHeader } from "@/components/shared/ui";
import { assignmentAction } from "./actions";

export default async function Assignments({ searchParams }: { searchParams: PageQuery }) {
  const { id } = await requireRole("INSTRUCTOR");
  const [courses, assignments, { notice, error }] = await Promise.all([listCourses(id, "teacher"), teacherAssignments(id), searchParams]);
  return <>
    <PageHeader title="Assignments" subtitle="Manage assessments across your courses" />
    <Flash notice={notice} error={error} />
    <Split>
      <Card title="Course assignments"><AssignmentRows assignments={assignments} area="instructor" /></Card>
      <Card title="Create assignment"><AssignmentEditor action={assignmentAction.bind(null, null, null)} courses={courses} /></Card>
    </Split>
  </>;
}
