import type { Metadata } from "next";
import { SubmitButton } from "@/components/shared/submit-button";
import {
  Card,
  EmptyState,
  Field,
  Flash,
  PageHeader,
  RowLink,
  inputClass,
} from "@/components/shared/ui";
import { requireRole } from "@/lib/authz";
import { getInstructorCourses } from "@/server/instructor-courses";
import { createCourseAction } from "./actions";

export const metadata: Metadata = { title: "My courses · Schola" };

// Instructor course list and "create course" form (FR-004, FR-005).
export default async function InstructorCoursesPage({
  searchParams,
}: {
  searchParams: Promise<{ notice?: string; error?: string }>;
}) {
  const user = await requireRole("INSTRUCTOR");
  const { notice, error } = await searchParams;
  const courses = await getInstructorCourses(user.id);

  return (
    <>
      <PageHeader title="My courses" subtitle="Courses and sections you teach" />
      <Flash notice={notice} error={error} />

      <div className="grid gap-4 lg:grid-cols-[1.5fr_1fr]">
        <Card title="Courses">
          {courses.length === 0 ? (
            <EmptyState title="No courses yet">Create your first course on the right.</EmptyState>
          ) : (
            <ul className="space-y-2">
              {courses.map((course) => (
                <li key={course.id}>
                  <RowLink href={`/instructor/courses/${course.id}`}>
                    <span>
                      <span className="font-semibold">{course.title}</span>
                      <span className="block text-xs text-muted-foreground">
                        {course.code} · {course.term}
                      </span>
                    </span>
                    <span className="text-muted-foreground">
                      {course.sections.length} section{course.sections.length === 1 ? "" : "s"} •{" "}
                      {course.studentCount} student{course.studentCount === 1 ? "" : "s"}
                    </span>
                  </RowLink>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card title="Create a course">
          <form action={createCourseAction} className="space-y-4">
            <Field label="Course code" htmlFor="code">
              <input
                id="code"
                name="code"
                required
                maxLength={12}
                placeholder="CSC 3324"
                className={inputClass}
              />
            </Field>
            <Field label="Title" htmlFor="title">
              <input
                id="title"
                name="title"
                required
                maxLength={120}
                placeholder="Software Engineering"
                className={inputClass}
              />
            </Field>
            <Field label="Term" htmlFor="term">
              <input
                id="term"
                name="term"
                required
                maxLength={40}
                defaultValue="Fall 2026"
                className={inputClass}
              />
            </Field>
            <Field
              label="Sections"
              htmlFor="sections"
              hint="One or more, separated by commas. You can add sections later."
            >
              <input
                id="sections"
                name="sections"
                required
                defaultValue="A"
                placeholder="A, B"
                className={inputClass}
              />
            </Field>
            <SubmitButton pendingLabel="Creating…">Create course</SubmitButton>
          </form>
        </Card>
      </div>
    </>
  );
}
