import type { Metadata } from "next";
import { Book } from "@/components/shared/book";
import { Select, TextInput } from "@/components/shared/form";
import { DetailList, Inline, Stack, Toolbar } from "@/components/shared/layout";
import { SubmitButton } from "@/components/shared/submit-button";
import {
  Card,
  EmptyState,
  Field,
  Flash,
  LinkButton,
  PageHeader,
  Pill,
  param,
  type PillTone,
} from "@/components/shared/ui";
import { ASSIGNMENT_STATE_LABEL, MAX_TITLE, type AssignmentState } from "@/lib/assignments";
import { requireRole } from "@/lib/authz";
import { dateTime } from "@/lib/dates";
import { listAssignments, type AssignmentRow } from "@/server/assignments";
import { gradingOverview, type GradingRow } from "@/server/grading";
import { getInstructorCourses } from "@/server/instructor-courses";
import { createAssignmentAction } from "./actions";

export const metadata: Metadata = { title: "Assignments · Schola" };

const STATE_TONE: Record<AssignmentState, PillTone> = {
  DRAFT: "neutral",
  OPEN: "green",
  CLOSED: "amber",
};

const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? "" : "s"}`;

/** Still needs the instructor: a draft, or submissions not yet approved or released. */
function needsWork(row: AssignmentRow, grading: GradingRow | undefined): boolean {
  if (row.state === "DRAFT") return true;
  if (!grading?.closed) return false;
  return grading.approved < grading.submitted || grading.released < grading.submitted;
}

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
  const courseIds = course ? [course.id] : courses.map((c) => c.id);
  const [assignments, grading] = await Promise.all([
    listAssignments(courseIds),
    gradingOverview(courseIds),
  ]);
  const gradingOf = new Map(grading.map((row) => [row.id, row]));
  const initialPage = Number(param(query.page) ?? 0) || 0;
  const count = (state: AssignmentState) => assignments.filter((a) => a.state === state).length;

  return (
    <>
      <PageHeader title="Assignments" subtitle="Create, publish and follow the work you set" />
      <Flash notice={param(query.notice)} error={param(query.error)} />

      <Stack>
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
              <EmptyState title="No assignments yet">Start a draft below.</EmptyState>
            ) : (
              // One assignment per page, with how far it is; open one to edit it.
              <Book
                cover={{
                  eyebrow: [...new Set(assignments.map((a) => a.courseCode))].join(" · "),
                  title: course ? `Assignments · ${course.code}` : "Your assignments",
                  details: [
                    { label: "Drafts", value: String(count("DRAFT")) },
                    { label: "Open", value: String(count("OPEN")) },
                    { label: "Closed", value: String(count("CLOSED")) },
                  ],
                  note: "The ribbon marks drafts and grades still to approve or release.",
                }}
                initialPage={initialPage}
                pages={assignments.map((a) => ({
                  id: a.id,
                  label: a.title,
                  meta: <Pill tone={STATE_TONE[a.state]}>{ASSIGNMENT_STATE_LABEL[a.state]}</Pill>,
                  unfinished: needsWork(a, gradingOf.get(a.id)),
                  content: <AssignmentPage row={a} grading={gradingOf.get(a.id)} />,
                }))}
              />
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
      </Stack>
    </>
  );
}

/** One page of the book: the assignment's details and, once published, its grading. */
function AssignmentPage({ row, grading }: { row: AssignmentRow; grading: GradingRow | undefined }) {
  return (
    <Stack>
      <DetailList
        items={[
          { label: "Course", value: `${row.courseCode} · ${row.sectionName}` },
          { label: "Due", value: row.dueAt ? dateTime(row.dueAt) : "no deadline yet" },
          {
            label: "Worth",
            value: `${plural(row.questionCount, "question")}, ${plural(row.points, "point")}`,
          },
          ...(grading
            ? [
                { label: "Submitted", value: String(grading.submitted) },
                {
                  label: "Grades",
                  value: grading.closed
                    ? `${grading.approved} approved, ${grading.released} released`
                    : "drafted after the deadline",
                },
                { label: "Rubric", value: grading.rubricApproved ? "approved" : "not approved yet" },
              ]
            : []),
        ]}
      />
      <Inline>
        <LinkButton href={`/instructor/assignments/${row.id}`}>
          {row.state === "DRAFT" ? "Continue the draft" : "Open assignment"}
        </LinkButton>
        {grading?.closed && (
          <LinkButton href={`/instructor/grading/${row.id}`} variant="outline">
            Review grades
          </LinkButton>
        )}
      </Inline>
    </Stack>
  );
}
