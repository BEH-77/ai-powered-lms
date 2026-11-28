import { requireCourseInstructor } from "@/lib/authz";
import { routeId } from "@/server/actions";
import { assistantJobs } from "@/server/courses";
import { listAssistants, type Assistant } from "@/server/repositories/courses";
import { CourseTabs } from "@/components/shared/course-tabs";
import { Choices, Fold, Input, Picker, type PageQuery } from "@/components/shared/lms";
import { Split, Stack, Text } from "@/components/shared/layout";
import { SubmitButton } from "@/components/shared/submit-button";
import { Card, Flash, PageHeader } from "@/components/shared/ui";
import { courseAction } from "../../actions";

export default async function AssistantPage({ params, searchParams }: { params: Promise<{ courseId: string }>; searchParams: PageQuery }) {
  const course = routeId((await params).courseId);
  await requireCourseInstructor(course);
  const [rows, { notice, error }] = await Promise.all([listAssistants(course), searchParams]);
  return <>
    <PageHeader title="Teaching assistants" subtitle="Manage student assistants, lab assistants, and graders for this offering" />
    <CourseTabs courseId={String(course)} current="assistant" />
    <Flash notice={notice} error={error} />
    <Split>
      <Card title="Appointments"><Stack gap="sm">
        {!rows.length && <Text tone="muted">No student assistants have been appointed.</Text>}
        {rows.map((row) => <Fold key={row.assistant_id} label={`${row.name} · ${row.job_type}`}>
          <AssistantForm course={course} row={row} />
        </Fold>)}
      </Stack></Card>
      <Card title="Appoint a student"><AssistantForm course={course} /></Card>
    </Split>
  </>;
}

function AssistantForm({ course, row }: { course: number; row?: Assistant }) {
  return <form action={courseAction.bind(null, course, "assistant")}><Stack gap="sm">
    {row ? <input type="hidden" name="student" value={row.student_number} /> : <Input name="student" label="Student number" maxLength={12} required />}
    <Picker name="job" label="Role" defaultValue={row?.job_type}><Choices items={assistantJobs} /></Picker>
    <Input name="start" label="Start date" type="date" defaultValue={row?.start_date} required />
    <Input name="end" label="End date" type="date" defaultValue={row?.end_date ?? ""} />
    <SubmitButton pendingLabel="Saving…">{row ? "Save appointment" : "Appoint assistant"}</SubmitButton>
  </Stack></form>;
}
