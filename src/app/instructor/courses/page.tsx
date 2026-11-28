import type { Metadata } from "next";
import { requireRole } from "@/lib/authz";
import { listCatalog, listCourses } from "@/server/repositories/courses";
import { Area, Fold, InfoRow, Input, OfferingRows, Picker, type PageQuery } from "@/components/shared/lms";
import { Split, Stack } from "@/components/shared/layout";
import { SubmitButton } from "@/components/shared/submit-button";
import { Card, Flash, PageHeader, Pill } from "@/components/shared/ui";
import { createCourseAction } from "./actions";

export const metadata: Metadata = { title: "My courses · Schola" };

export default async function InstructorCoursesPage({ searchParams }: { searchParams: PageQuery }) {
  const user = await requireRole("INSTRUCTOR");
  const [catalog, courses, { notice, error }] = await Promise.all([listCatalog(), listCourses(user.id, "teacher"), searchParams]);
  return <>
    <PageHeader title="My courses" subtitle="Browse the catalog and manage the offerings you teach" />
    <Flash notice={notice} error={error} />
    <Split>
      <Stack>
        <Card title="My offerings"><OfferingRows courses={courses} area="instructor" /></Card>
        <Card title="Course catalog"><Fold label={`View ${catalog.length} catalog entries`}>
          {catalog.map((item) => <InfoRow key={item.code} title={`${item.code} · ${item.title}`} detail={item.description}><Pill>{item.credits} credits</Pill></InfoRow>)}
        </Fold></Card>
      </Stack>
      <Card title="Create an offering">
        <form action={createCourseAction}><Stack gap="sm">
          <Input name="code" label="Course code" maxLength={12} required hint="Use an existing catalog code or enter a new code." />
          <Fold label="Details for a new catalog code">
            <Stack gap="sm">
              <Input name="catalogTitle" label="Catalog title" maxLength={100} />
              <Area name="catalogDescription" label="Catalog description" maxLength={500} />
              <Picker name="credits" label="Credits"><option>3</option><option>4</option></Picker>
            </Stack>
          </Fold>
          <Input name="semester" label="Semester" maxLength={20} required />
          <Input name="year" label="Year" type="number" min={1900} max={32767} defaultValue={new Date().getUTCFullYear()} required />
          <Input name="section" label="Section" defaultValue="01" maxLength={10} required />
          <Input name="capacity" label="Seat capacity" defaultValue={40} type="number" min={36} max={45} required />
          <SubmitButton pendingLabel="Creating…">Create offering</SubmitButton>
        </Stack></form>
      </Card>
    </Split>
  </>;
}
