import type { Metadata } from "next";
import { AppearanceOptions } from "@/components/layout/theme-controls";
import { SubmitButton } from "@/components/shared/submit-button";
import { Card, EmptyState, Flash, PageHeader, inputClass } from "@/components/shared/ui";
import { MAX_THRESHOLD, MIN_THRESHOLD } from "@/lib/alerts";
import { requireRole } from "@/lib/authz";
import { MIN_GROUP_SIZE } from "@/lib/privacy";
import { getInstructorCourses } from "@/server/instructor-courses";
import { setAlertThreshold } from "./actions";

export const metadata: Metadata = { title: "Settings · Schola" };

// Instructor settings: weak-concept alert threshold per section (FR-039).
export default async function InstructorSettingsPage({
  searchParams,
}: {
  searchParams: Promise<{ notice?: string; error?: string }>;
}) {
  const user = await requireRole("INSTRUCTOR");
  const { notice, error } = await searchParams;
  const courses = await getInstructorCourses(user.id);

  return (
    <>
      <PageHeader title="Settings" subtitle="Your account, appearance and alert thresholds" />
      <Flash notice={notice} error={error} />

      <div className="grid max-w-3xl gap-4">
        <Card title="Account">
          <dl className="grid gap-2 text-sm sm:grid-cols-[8rem_1fr]">
            <dt className="text-muted-foreground">Name</dt>
            <dd className="font-medium">{user.name}</dd>
            <dt className="text-muted-foreground">University email</dt>
            <dd className="font-medium">{user.email}</dd>
            <dt className="text-muted-foreground">Role</dt>
            <dd className="font-medium">Instructor</dd>
          </dl>
        </Card>

        <Card title="Appearance">
          <AppearanceOptions />
        </Card>

        <Card title="Weak-concept alerts">
          <p className="mb-4 text-sm text-muted-foreground">
            You get an alert on your dashboard when more than this share of a section is rated
            Weak on a concept. Sections with fewer than {MIN_GROUP_SIZE} students never raise
            alerts, to protect student privacy.
          </p>
          {courses.length === 0 ? (
            <EmptyState title="No courses yet" />
          ) : (
            <ul className="divide-y border-y">
              {courses.flatMap((course) =>
                course.sections.map((section) => (
                  <li key={section.id} className="py-3">
                    <form
                      action={setAlertThreshold}
                      className="flex flex-wrap items-center justify-between gap-3"
                    >
                      <input type="hidden" name="sectionId" value={section.id} />
                      <label htmlFor={`threshold-${section.id}`} className="text-sm">
                        <span className="font-semibold">{course.title}</span>
                        <span className="text-muted-foreground">
                          {" "}
                          · {section.name} · {section.studentIds.length} students
                        </span>
                      </label>
                      <span className="flex items-center gap-2">
                        <input
                          id={`threshold-${section.id}`}
                          name="threshold"
                          type="number"
                          min={MIN_THRESHOLD}
                          max={MAX_THRESHOLD}
                          step={1}
                          required
                          defaultValue={section.weakAlertThreshold}
                          className={`${inputClass} w-20`}
                        />
                        <span className="text-sm text-muted-foreground">%</span>
                        <SubmitButton variant="outline">Save</SubmitButton>
                      </span>
                    </form>
                  </li>
                ))
              )}
            </ul>
          )}
        </Card>
      </div>
    </>
  );
}
