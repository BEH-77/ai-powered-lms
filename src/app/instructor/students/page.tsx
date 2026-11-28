import { requireRole } from "@/lib/authz";
import { points } from "@/lib/lms";
import { taughtStudents } from "@/server/repositories/analytics";
import { InfoRow } from "@/components/shared/lms";
import { TextLink } from "@/components/shared/layout";
import { Card, PageHeader, Pill } from "@/components/shared/ui";

export default async function Students() {
  const { id } = await requireRole("INSTRUCTOR");
  const roster = await taughtStudents(id);
  return <>
    <PageHeader title="Students" subtitle="Browse enrolled students across the offerings you teach" />
    <Card title="Course rosters">{roster.map((item) => <InfoRow key={item.enrollment_id} title={item.name}
      detail={`${item.student_number} · ${item.code} section ${item.section} · Seat ${item.seat_number}`}>
      {item.final_grade !== null && <Pill>{points(item.final_grade)}%</Pill>}
      <TextLink href={`/instructor/courses/${item.course_id}`}>Open roster</TextLink>
    </InfoRow>)}</Card>
  </>;
}
