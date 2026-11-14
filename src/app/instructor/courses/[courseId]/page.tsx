import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CourseTabs } from "@/components/shared/course-tabs";
import { SubmitButton } from "@/components/shared/submit-button";
import { Card, Field, Flash, PageHeader, Pill, inputClass } from "@/components/shared/ui";
import { requireCourseInstructor } from "@/lib/authz";
import { getCourseSetup, withStudentsMessage } from "@/server/course-setup";
import { addSectionAction, deleteCourseAction, importRosterAction } from "../actions";

export const metadata: Metadata = { title: "Course setup · Schola" };

// WF-09 (first half) · Course setup: sections and roster import (FR-005, FR-006).
export default async function CourseSetupPage({
  params,
  searchParams,
}: {
  params: Promise<{ courseId: string }>;
  searchParams: Promise<{ notice?: string; error?: string }>;
}) {
  const { courseId } = await params;
  await requireCourseInstructor(courseId);
  const { notice, error } = await searchParams;
  const course = await getCourseSetup(courseId);
  if (!course) notFound();
  const total = course.sections.reduce((sum, s) => sum + s.enrollments.length, 0);

  return (
    <>
      <PageHeader
        title={course.title}
        subtitle={`${course.code} · ${course.term} · ${total} student${total === 1 ? "" : "s"}`}
        back={{ href: "/instructor/courses", label: "My courses" }}
      />
      <CourseTabs courseId={course.id} current="setup" />
      <Flash notice={notice} error={error} />

      <div className="grid gap-4 lg:grid-cols-[1.5fr_1fr]">
        <Card title="Sections and roster">
          <ul className="space-y-2">
            {course.sections.map((section) => (
              <li key={section.id}>
                <details className="group rounded-lg border border-primary/15 bg-primary/5">
                  <summary className="flex cursor-pointer items-center justify-between gap-3 px-3.5 py-2.5 text-sm outline-none focus-visible:ring-3 focus-visible:ring-primary/30">
                    <span className="font-semibold">{section.name}</span>
                    <Pill tone={section.enrollments.length === 0 ? "neutral" : "blue"}>
                      {section.enrollments.length} student
                      {section.enrollments.length === 1 ? "" : "s"}
                    </Pill>
                  </summary>
                  {section.enrollments.length === 0 ? (
                    <p className="border-t border-primary/15 px-3.5 py-3 text-sm text-muted-foreground">
                      No students yet. Import a roster to enroll them.
                    </p>
                  ) : (
                    <ul className="divide-y divide-primary/10 border-t border-primary/15 bg-card text-sm">
                      {section.enrollments.map(({ user }) => (
                        <li
                          key={user.id}
                          className="flex flex-wrap justify-between gap-x-4 px-3.5 py-2"
                        >
                          <Link
                            href={`/instructor/students?course=${course.id}&student=${user.id}`}
                            className="font-medium text-primary underline-offset-4 hover:underline"
                          >
                            {user.name}
                            <span className="sr-only">: open learning profile</span>
                          </Link>
                          <span className="text-muted-foreground">{user.email}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </details>
              </li>
            ))}
          </ul>
        </Card>

        <div className="space-y-4">
          <Card title="Import roster (CSV)">
            <form action={importRosterAction} className="space-y-4">
              <input type="hidden" name="courseId" value={course.id} />
              <Field
                label="CSV file"
                htmlFor="file"
                hint='First row: "email, name" and optionally "section". New emails get a student account.'
              >
                <input
                  id="file"
                  name="file"
                  type="file"
                  accept=".csv,text/csv"
                  required
                  className={`${inputClass} file:mr-3 file:rounded-md file:border-0 file:bg-primary/10 file:px-3 file:py-1 file:text-sm file:font-semibold file:text-primary`}
                />
              </Field>
              <Field
                label="Section for rows without a section"
                htmlFor="sectionId"
              >
                <select id="sectionId" name="sectionId" className={inputClass}>
                  {course.sections.map((section) => (
                    <option key={section.id} value={section.id}>
                      {section.name}
                    </option>
                  ))}
                </select>
              </Field>
              <SubmitButton pendingLabel="Importing…">Import roster</SubmitButton>
            </form>
          </Card>

          <Card title="Add a section">
            <form action={addSectionAction} className="flex items-end gap-2">
              <input type="hidden" name="courseId" value={course.id} />
              <Field label="Section name" htmlFor="name" className="flex-1">
                <input
                  id="name"
                  name="name"
                  required
                  maxLength={40}
                  placeholder="B"
                  className={inputClass}
                />
              </Field>
              <SubmitButton variant="outline">Add</SubmitButton>
            </form>
          </Card>

          <Card title="Delete this course">
            {total > 0 ? (
              <p className="text-sm text-muted-foreground">{withStudentsMessage(total)}</p>
            ) : (
              <form action={deleteCourseAction} className="space-y-4">
                <input type="hidden" name="courseId" value={course.id} />
                <p className="text-sm text-muted-foreground">
                  Removes {course.code} with its sections, materials, concepts, questions, assessments
                  and assignments. This cannot be undone.
                </p>
                <Field label={`Type ${course.code} to confirm`} htmlFor="confirm">
                  <input
                    id="confirm"
                    name="confirm"
                    required
                    autoComplete="off"
                    spellCheck={false}
                    maxLength={40}
                    className={inputClass}
                  />
                </Field>
                <SubmitButton variant="destructive" pendingLabel="Deleting…">
                  Delete course
                </SubmitButton>
              </form>
            )}
          </Card>
        </div>
      </div>
    </>
  );
}
