import type { Metadata } from "next";
import { Select, TextInput } from "@/components/shared/form";
import { RowText, Split, Stack, Toolbar } from "@/components/shared/layout";
import { SubmitButton } from "@/components/shared/submit-button";
import {
  Card,
  EmptyState,
  Field,
  Flash,
  PageHeader,
  Pill,
  RowLink,
  param,
  type PillTone,
} from "@/components/shared/ui";
import { ASSIGNMENT_STATE_LABEL, MAX_TITLE, type AssignmentState } from "@/lib/assignments";
import { requireRole } from "@/lib/authz";
import { dateTime } from "@/lib/dates";
import { listAssignments } from "@/server/assignments";
import { getInstructorCourses } from "@/server/instructor-courses";
import { createAssignmentAction } from "./actions";

export const metadata: Metadata = { title: "Assignments · Schola" };

const STATE_TONE: Record<AssignmentState, PillTone> = {
  DRAFT: "neutral",
  OPEN: "green",
  CLOSED: "amber",
};

const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? "" : "s"}`;

// The instructor's assignments and the start of a new one (WF-13, FR-043).
export default async function AssignmentsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await requireRole("INSTRUCTOR");
  const query = await searchParams;
  // Only the instructor's own courses can be listed or chosen (NFR-08).
  const courses = await getInstructorCourses(user.id);
  const course = courses.find((c) => c.id === param(query.course));
  const assignments = await listAssignments(course ? [course.id] : courses.map((c) => c.id));

  return (
    <>
      <PageHeader title="Assignments" subtitle="Create, publish and follow the work you set" />
      <Flash notice={param(query.notice)} error={param(query.error)} />

      <Split>
        <Card title={course ? `Assignments · ${course.code}` : "All assignments"}>
          <Stack>
            {courses.length > 1 && (
              <form method="get">
                <Toolbar>
                  <Field label="Course" htmlFor="course">
                    <Select id="course" name="course" defaultValue={course?.id ?? ""}>
                      <option value="">All my courses</option>
                      {courses.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.code} · {c.title}
                        </option>
                      ))}
                    </Select>
                  </Field>
                  <SubmitButton variant="outline">Apply</SubmitButton>
                </Toolbar>
              </form>
            )}
            {assignments.length === 0 ? (
              <EmptyState title="No assignments yet">Start a draft on the right.</EmptyState>
            ) : (
              <Stack gap="sm" as="ul">
                {assignments.map((a) => (
                  <li key={a.id}>
                    <RowLink href={`/instructor/assignments/${a.id}`}>
                      <RowText
                        title={a.title}
                        detail={`${a.courseCode} · ${a.sectionName} · ${
                          a.dueAt ? `due ${dateTime(a.dueAt)}` : "no deadline yet"
                        } · ${plural(a.questionCount, "question")}`}
                      />
                      <Pill tone={STATE_TONE[a.state]}>{ASSIGNMENT_STATE_LABEL[a.state]}</Pill>
                    </RowLink>
                  </li>
                ))}
              </Stack>
            )}
          </Stack>
        </Card>

        <Card title="Create an assignment">
          {courses.length === 0 ? (
            <EmptyState title="No courses yet">Create a course first.</EmptyState>
          ) : (
            <form action={createAssignmentAction}>
              <Stack>
                <Field
                  label="Course"
                  htmlFor="courseId"
                  hint="The course cannot change once the draft exists."
                >
                  <Select
                    id="courseId"
                    name="courseId"
                    defaultValue={course?.id ?? courses[0].id}
                    key={course?.id ?? "all"}
                  >
                    {courses.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.code} · {c.title}
                      </option>
                    ))}
                  </Select>
                </Field>
                <Field label="Assignment" htmlFor="title">
                  <TextInput
                    id="title"
                    name="title"
                    required
                    minLength={2}
                    maxLength={MAX_TITLE}
                    placeholder="Homework 3"
                  />
                </Field>
                <SubmitButton pendingLabel="Creating…">Start a draft</SubmitButton>
              </Stack>
            </form>
          )}
        </Card>
      </Split>
    </>
  );
}
