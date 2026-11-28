import { notFound } from "next/navigation";
import { requireCourseInstructor } from "@/lib/authz";
import { points } from "@/lib/lms";
import { routeId } from "@/server/actions";
import { enrollmentStatuses } from "@/server/courses";
import { courseDetails, listRoster, type RosterEntry } from "@/server/repositories/courses";
import { CourseTabs } from "@/components/shared/course-tabs";
import { CheckItem } from "@/components/shared/form";
import { Choices, Fold, Input, Picker, type PageQuery } from "@/components/shared/lms";
import { DetailList, Inline, Split, Stack, Text } from "@/components/shared/layout";
import { SubmitButton } from "@/components/shared/submit-button";
import { Card, Flash, PageHeader } from "@/components/shared/ui";
import { courseAction } from "../actions";

export default async function InstructorCourse({ params, searchParams }: {
  params: Promise<{ courseId: string }>; searchParams: PageQuery;
}) {
  const course = routeId((await params).courseId);
  await requireCourseInstructor(course);
  const [offering, roster, { notice, error }] = await Promise.all([courseDetails(course), listRoster(course), searchParams]);
  if (!offering) notFound();
  return <>
    <PageHeader title={offering.title} subtitle={`${offering.code} · ${offering.semester} ${offering.year} · Section ${offering.section}`} back={{ href: "/instructor/courses", label: "My courses" }} />
    <CourseTabs courseId={String(course)} current="setup" />
    <Flash notice={notice} error={error} />
    <Split>
      <Card title="Roster">
        <Stack gap="sm">
          <Text tone="muted">{roster.length} of {offering.capacity} seats reserved. Withdrawn enrollments retain their seats and academic records.</Text>
          {roster.map((row) => <Fold key={row.enrollment_id} label={`Seat ${row.seat_number} · ${row.name} · ${row.status}`}>
            <EnrollmentForm course={course} capacity={offering.capacity} row={row} />
          </Fold>)}
          <Fold label="Enroll a student">
            <EnrollmentForm course={course} capacity={offering.capacity} />
          </Fold>
        </Stack>
      </Card>
      <Card title="Offering settings">
        <Stack>
          <DetailList items={[
            { label: "Credits", value: offering.credits },
            { label: "Catalog description", value: offering.description ?? "—" },
          ]} />
          <form action={courseAction.bind(null, course, "offering")}><Stack gap="sm">
            <Input label="Capacity" name="capacity" type="number" min={36} max={45} defaultValue={offering.capacity} required />
            <CheckItem id="archive-offering" name="archived" value="1" label="Archive offering" defaultChecked={offering.is_archived === 1} />
            <SubmitButton pendingLabel="Saving…">Save offering</SubmitButton>
          </Stack></form>
        </Stack>
      </Card>
    </Split>
  </>;
}

function EnrollmentForm({ course, capacity, row }: { course: number; capacity: number; row?: RosterEntry }) {
  return <form action={courseAction.bind(null, course, "enrollment")}><Stack gap="sm">
    {row ? <>
      <input type="hidden" name="enrollment" value={row.enrollment_id} />
      <Text tone="muted">{row.student_number}{row.major ? ` · ${row.major}` : ""} · Enrolled {row.enrollment_date}</Text>
    </> : <Input name="student" label="Student number" maxLength={12} required />}
    <Input name="seat" label="Seat number" type="number" min={1} max={capacity} defaultValue={row?.seat_number} required />
    {row && <>
      <Picker name="status" label="Enrollment status" defaultValue={row.status}><Choices items={enrollmentStatuses} /></Picker>
      <Input name="grade" label="Final course grade (%)" type="number" min={0} max={100} step="0.01" defaultValue={row.final_grade === null ? "" : points(row.final_grade)} />
    </>}
    <Inline><SubmitButton pendingLabel="Saving…">{row ? "Save enrollment" : "Enroll student"}</SubmitButton></Inline>
  </Stack></form>;
}
