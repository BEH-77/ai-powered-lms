import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { CourseTabs } from "@/components/shared/course-tabs";
import { SubmitButton } from "@/components/shared/submit-button";
import {
  Card,
  EmptyState,
  Field,
  Flash,
  PageHeader,
  Pill,
  RowLink,
  inputClass,
} from "@/components/shared/ui";
import { requireCourseInstructor } from "@/lib/authz";
import { dateTime, toLocalInput } from "@/lib/dates";
import { db } from "@/lib/db";
import { listAssessments } from "@/server/assessments";
import { createAssessmentAction } from "./actions";

export const metadata: Metadata = { title: "Assessments · Schola" };

// Instructor list of assessments (quizzes, exams) for a course (FR-019).
export default async function AssessmentsPage({
  params,
  searchParams,
}: {
  params: Promise<{ courseId: string }>;
  searchParams: Promise<{ notice?: string; error?: string }>;
}) {
  const { courseId } = await params;
  await requireCourseInstructor(courseId);
  const { notice, error } = await searchParams;
  const [course, assessments] = await Promise.all([
    db.course.findUnique({
      where: { id: courseId },
      select: { title: true, sections: { orderBy: { name: "asc" }, select: { id: true, name: true } } },
    }),
    listAssessments(courseId),
  ]);
  if (!course) notFound();
  const now = new Date();

  return (
    <>
      <PageHeader
        title="Assessments"
        subtitle={`Import scores and release concept-level results · ${course.title}`}
        back={{ href: "/instructor/courses", label: "My courses" }}
      />
      <CourseTabs courseId={courseId} current="assessments" />
      <Flash notice={notice} error={error} />

      <div className="grid items-start gap-4 lg:grid-cols-[1.5fr_1fr]">
        <Card title="Quizzes and exams">
          {assessments.length === 0 ? (
            <EmptyState title="No assessments yet">Add one on the right.</EmptyState>
          ) : (
            <ul className="space-y-2">
              {assessments.map((a) => (
                <li key={a.id}>
                  <RowLink href={`/instructor/courses/${courseId}/assessments/${a.id}`}>
                    <span>
                      <span className="font-semibold">{a.title}</span>
                      <span className="block text-xs text-muted-foreground">
                        {a.sectionName} · {dateTime(a.scheduledAt)}
                      </span>
                    </span>
                    {a.releasedAt ? (
                      <Pill tone="green">Released</Pill>
                    ) : a.hasScores ? (
                      <Pill tone="amber">
                        {a.unmapped > 0 ? "Scores imported · map questions" : "Ready to release"}
                      </Pill>
                    ) : (
                      <Pill tone="neutral">{a.scheduledAt > now ? "Scheduled" : "No scores yet"}</Pill>
                    )}
                  </RowLink>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card title="Add an assessment">
          <form action={createAssessmentAction} className="space-y-4">
            <input type="hidden" name="courseId" value={courseId} />
            <Field label="Title" htmlFor="title">
              <input
                id="title"
                name="title"
                required
                maxLength={80}
                placeholder="Quiz 3"
                className={inputClass}
              />
            </Field>
            <Field label="Section" htmlFor="sectionId">
              <select id="sectionId" name="sectionId" className={inputClass}>
                {course.sections.map((section) => (
                  <option key={section.id} value={section.id}>
                    {section.name}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Date and time" htmlFor="scheduledAt">
              <input
                id="scheduledAt"
                name="scheduledAt"
                type="datetime-local"
                required
                defaultValue={toLocalInput(now)}
                className={inputClass}
              />
            </Field>
            <SubmitButton pendingLabel="Adding…">Add assessment</SubmitButton>
          </form>
        </Card>
      </div>
    </>
  );
}
