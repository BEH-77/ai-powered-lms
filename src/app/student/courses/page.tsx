import { requireRole } from "@/lib/authz";
import { listCatalog, listCourses } from "@/server/repositories/courses";
import { Fold, InfoRow, OfferingRows } from "@/components/shared/lms";
import { Stack } from "@/components/shared/layout";
import { Card, PageHeader, Pill } from "@/components/shared/ui";

export default async function Courses() {
  const { id } = await requireRole("STUDENT");
  const [courses, catalog] = await Promise.all([listCourses(id, "student"), listCatalog()]);
  return <>
    <PageHeader title="My courses" subtitle="Open an enrolled course or browse the academic catalog" />
    <Stack>
      <Card title="Enrolled offerings"><OfferingRows courses={courses.filter((course) => course.enrollment_status === "Enrolled")} area="student" /></Card>
      <Card title="Course catalog"><Fold label={`Browse ${catalog.length} courses`}>
        {catalog.map((item) => <InfoRow key={item.code} title={`${item.code} · ${item.title}`} detail={item.description}><Pill>{item.credits} credits</Pill></InfoRow>)}
      </Fold></Card>
    </Stack>
  </>;
}
