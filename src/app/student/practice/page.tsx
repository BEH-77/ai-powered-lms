import { requireRole } from "@/lib/authz";
import { canPractice } from "@/server/submissions";
import { studentAssignments } from "@/server/repositories/assignments";
import { AssignmentRows } from "@/components/shared/lms";
import { Card, PageHeader } from "@/components/shared/ui";

export default async function Practice() {
  const { id } = await requireRole("STUDENT");
  const rows = (await studentAssignments(id)).filter((row) => canPractice(row) && !row.is_archived);
  return <>
    <PageHeader title="Practice" subtitle="Revisit past work, use progressive hints and try a question again" />
    <Card title="Assignments available for practice"><AssignmentRows assignments={rows} area="student" /></Card>
  </>;
}
