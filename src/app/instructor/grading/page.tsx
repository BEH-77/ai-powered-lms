import { requireRole } from "@/lib/authz";
import { teacherAssignments } from "@/server/repositories/assignments";
import { pendingReview } from "@/server/repositories/submissions";
import { RowText, Stack } from "@/components/shared/layout";
import { Card, EmptyState, PageHeader, Pill, RowLink } from "@/components/shared/ui";

export default async function Grading() {
  const { id } = await requireRole("INSTRUCTOR");
  const [assignments, queue] = await Promise.all([teacherAssignments(id), pendingReview(id)]);
  const submitted = assignments.filter((row) => row.submission_count > 0);
  return <>
    <PageHeader title="Grade review" subtitle="Review handed-in answers and set the final grades" />
    <Stack>
      <Card title="Pending review">
        {queue.length ? <ul>{queue.map((row) => <li key={row.assign_id}>
          <RowLink href={`/instructor/grading/${row.assign_id}`}><RowText title={row.title} detail={row.code} /><Pill tone="amber">{row.pending} pending</Pill></RowLink>
        </li>)}</ul> : <EmptyState title="No pending submissions" />}
      </Card>
      <Card title="Assignments with submissions"><ul>{submitted.map((row) => <li key={row.assign_id}>
        <RowLink href={`/instructor/grading/${row.assign_id}`}><RowText title={row.title} detail={row.code} /><Pill>{row.submission_count} hand-ins</Pill></RowLink>
      </li>)}</ul></Card>
    </Stack>
  </>;
}
