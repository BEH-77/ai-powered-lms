import type { Metadata } from "next";
import Link from "next/link";
import { Card, EmptyState, LinkButton, PageHeader, Pill, ThresholdBar } from "@/components/shared/ui";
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

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

// A ruled ledger line that is one link (design v3).
const LEDGER_LINK =
  "group rounded-md px-3 py-3.5 outline-none transition-colors hover:bg-primary/5 focus-visible:ring-3 focus-visible:ring-primary/30";

// WF-08 · Instructor home (FR-004, FR-039)
// Design v3: the review queue leads (the instructor's main job), alerts show
// their numbers as data, and the term summary sits in the banner.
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
        meta={
          <p>
            <span className="font-semibold text-sidebar-foreground">This term</span>
            <span aria-hidden className="mx-2">
              ·
            </span>
            {plural(students, "student")} · {plural(courses.length, "course")} · {plural(sections, "section")}
          </p>
        }
      />

      <div className="motion-stagger grid items-start gap-stack lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
        <Card
          title={
            queue.total === 0 ? (
              "Nothing needs review"
            ) : (
              <>
                <span className="numeral mr-1 text-primary">{queue.total}</span>{" "}
                item{queue.total === 1 ? "" : "s"} need{queue.total === 1 ? "s" : ""} review
              </>
            )
          }
        >
          {queue.total === 0 ? (
            <p className="text-sm text-muted-foreground">
              AI drafts and proposals waiting for your decision will appear here.
            </p>
          ) : (
            <ul>
              {queue.items.map((item) => (
                <li key={item.label} className="border-b last:border-b-0">
                  <Link href={item.href} className={`${LEDGER_LINK} flex items-center justify-between gap-3 text-sm`}>
                    <span className="num">{item.label}</span>
                    <span aria-hidden className="text-primary transition-transform duration-(--motion-dur-quick) ease-enter group-hover:translate-x-0.5">
                      →
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
          {queue.items.length > 0 && (
            <div className="mt-5">
              <LinkButton href={queue.items[0].href}>Review now</LinkButton>
            </div>
          )}
        </Card>

        <Card
          title="Alerts"
          action={
            alerts.length > 0 ? (
              <Pill tone="amber">{plural(alerts.length, "weak-concept alert")}</Pill>
            ) : (
              <Pill tone="green">No alerts</Pill>
            )
          }
        >
          {alerts.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              No section is above its weak-concept threshold.
            </p>
          ) : (
            <ul>
              {alerts.slice(0, 5).map((alert) => (
                <li key={`${alert.sectionId}-${alert.conceptId}`} className="border-b last:border-b-0">
                  <Link
                    href={`/instructor/insights?course=${alert.courseId}&section=${alert.sectionId}`}
                    className={`${LEDGER_LINK} grid grid-cols-[3.75rem_minmax(0,1fr)_auto] items-center gap-x-4 text-sm`}
                  >
                    <span aria-hidden className="numeral text-[1.6rem]">
                      {alert.weak}/{alert.groupSize}
                    </span>
                    <span className="min-w-0">
                      <span className="block font-semibold">
                        <span className="sr-only">
                          {alert.weak} / {alert.groupSize}{" "}
                        </span>
                        weak on {alert.conceptName}
                      </span>
                      <span className="block truncate text-xs text-muted-foreground">
                        {alert.courseTitle} · {alert.sectionName}
                      </span>
                      <ThresholdBar value={alert.percent} threshold={alert.threshold} className="mt-2" />
                    </span>
                    <span className="num text-right">
                      <span className="block font-semibold">{alert.percent}%</span>
                      <span className="block text-xs text-muted-foreground">alert above {alert.threshold}%</span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
          {alerts.length > 5 && (
            <p className="mt-3 text-xs text-muted-foreground">
              {alerts.length - 5} more alert{alerts.length - 5 === 1 ? "" : "s"} in Class insights.
            </p>
          )}
          {hiddenSections > 0 && (
            <p className="mt-2 text-xs text-muted-foreground">
              {hiddenSections} section{hiddenSections === 1 ? " has" : "s have"} fewer than 5
              students, so class statistics are hidden for {hiddenSections === 1 ? "it" : "them"}.
            </p>
          )}
        </Card>
      </div>

      <Card title="My courses" className="mt-stack">
        {courses.length === 0 ? (
          <EmptyState title="No courses yet">Create your first course from My Courses.</EmptyState>
        ) : (
          <ul className="motion-stagger">
            {courses.map((course) => (
              <li key={course.id} className="border-b last:border-b-0">
                <Link
                  href={`/instructor/courses/${course.id}`}
                  className={`${LEDGER_LINK} grid items-baseline gap-x-6 gap-y-1 text-sm sm:grid-cols-[minmax(0,1fr)_7rem_minmax(0,12rem)]`}
                >
                  <span className="min-w-0">
                    <span className="font-heading text-lg leading-snug">{course.title}</span>
                    <span className="num ml-2 text-muted-foreground">{course.code}</span>
                  </span>
                  <span className="num text-muted-foreground sm:text-right">
                    {plural(course.studentCount, "student")}
                  </span>
                  <span className="num text-muted-foreground">
                    {course.sections
                      .map((s) => `${s.name.replace("Section ", "Sec. ")}: ${s.studentIds.length}`)
                      .join(", ")}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </>
  );
}
