import type { Metadata } from "next";
import { Card, EmptyState, LinkButton, PageHeader, Pill, RowLink } from "@/components/shared/ui";
import { requireRole } from "@/lib/authz";
import { getInstructorCourses, getReviewQueue, getWeakAlerts } from "@/server/instructor-courses";

export const metadata: Metadata = { title: "Dashboard · Schola" };

/** "Dr. Leila Benali" → "Dr. Benali"; otherwise the first name. */
function salutation(name: string): string {
  const parts = name.trim().split(/\s+/);
  if (/^(dr|prof)\.?$/i.test(parts[0]) && parts.length > 1) {
    return `${parts[0]} ${parts[parts.length - 1]}`;
  }
  return parts[0];
}

// WF-08 · Instructor home (FR-004, FR-039)
export default async function InstructorHome() {
  const user = await requireRole("INSTRUCTOR");
  const courses = await getInstructorCourses(user.id);
  const [{ alerts, hiddenSections }, queue] = await Promise.all([
    getWeakAlerts(courses),
    getReviewQueue(courses),
  ]);
  const students = new Set(courses.flatMap((c) => c.sections.flatMap((s) => s.studentIds))).size;
  const sections = courses.reduce((sum, c) => sum + c.sections.length, 0);

  return (
    <>
      <PageHeader
        title={`Welcome back, ${salutation(user.name)}`}
        subtitle="Courses, sections and tasks"
        photo="instructorHome"
      />

      <div className="motion-stagger grid gap-4 lg:grid-cols-[1.6fr_1fr]">
        <Card title="My courses">
          {courses.length === 0 ? (
            <EmptyState title="No courses yet">
              Create your first course from My Courses.
            </EmptyState>
          ) : (
            <ul className="motion-stagger space-y-2">
              {courses.map((course) => (
                <li key={course.id}>
                  <RowLink href={`/instructor/courses/${course.id}`}>
                    <span>
                      <span className="font-semibold">{course.title}</span>
                      <span className="text-muted-foreground"> • {course.code}</span>
                    </span>
                    <span className="text-muted-foreground">
                      {course.studentCount} student{course.studentCount === 1 ? "" : "s"} •{" "}
                      {course.sections
                        .map((s) => `${s.name.replace("Section ", "Sec. ")}: ${s.studentIds.length}`)
                        .join(", ")}
                    </span>
                  </RowLink>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card title="Alerts">
          {alerts.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              No section is above its weak-concept threshold.
            </p>
          ) : (
            <ul className="space-y-2">
              {alerts.slice(0, 5).map((alert) => (
                <li key={`${alert.sectionId}-${alert.conceptId}`}>
                  <RowLink href={`/instructor/insights?course=${alert.courseId}&section=${alert.sectionId}`}>
                    <span>
                      <span className="font-semibold">
                        {alert.weak} / {alert.groupSize} weak on {alert.conceptName}
                      </span>
                      <span className="block text-xs text-muted-foreground">
                        {alert.courseTitle} · {alert.sectionName} · {alert.percent}% (alert above{" "}
                        {alert.threshold}%)
                      </span>
                    </span>
                  </RowLink>
                </li>
              ))}
            </ul>
          )}
          {alerts.length > 5 && (
            <p className="mt-2 text-xs text-muted-foreground">
              {alerts.length - 5} more alert{alerts.length - 5 === 1 ? "" : "s"} in Class insights.
            </p>
          )}
          {hiddenSections > 0 && (
            <p className="mt-3 text-xs text-muted-foreground">
              {hiddenSections} section{hiddenSections === 1 ? " has" : "s have"} fewer than 5
              students, so class statistics are hidden for {hiddenSections === 1 ? "it" : "them"}.
            </p>
          )}
        </Card>
      </div>

      <div className="motion-stagger mt-4 grid gap-4 lg:grid-cols-[1.25fr_1.35fr]">
        <Card
          title={
            queue.total === 0
              ? "Nothing needs review"
              : `${queue.total} item${queue.total === 1 ? "" : "s"} need${queue.total === 1 ? "s" : ""} review`
          }
        >
          <p className="text-sm">
            {queue.total === 0
              ? "AI drafts and proposals waiting for your decision will appear here."
              : queue.items.map((item) => item.label).join(" • ")}
          </p>
          {queue.items.length > 0 && (
            <div className="mt-4 flex flex-wrap gap-2">
              <LinkButton href={queue.items[0].href}>Review now</LinkButton>
            </div>
          )}
        </Card>

        <Card title="This term">
          <p className="text-sm">
            {students} student{students === 1 ? "" : "s"} • {courses.length} course
            {courses.length === 1 ? "" : "s"} • {sections} section{sections === 1 ? "" : "s"}
          </p>
          <div className="mt-4">
            {alerts.length > 0 ? (
              <Pill tone="amber">
                {alerts.length} weak-concept alert{alerts.length === 1 ? "" : "s"}
              </Pill>
            ) : (
              <Pill tone="green">No alerts</Pill>
            )}
          </div>
        </Card>
      </div>
    </>
  );
}
