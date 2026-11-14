import type { Metadata } from "next";
import Link from "next/link";
import { X } from "lucide-react";
import { AssignedList } from "@/components/shared/assigned-list";
import { StudentCourseCard } from "@/components/shared/course-card";
import { Card, EmptyState, PageHeader, Pill, Row } from "@/components/shared/ui";
import { requireRole } from "@/lib/authz";
import { db } from "@/lib/db";
import { dueLabel, greeting, inDays } from "@/lib/dates";
import { assignedFor } from "@/server/assigned-practice";
import { getStudentCourses, syncReminders } from "@/server/student-courses";
import { dismissReminder } from "./settings/actions";

export const metadata: Metadata = { title: "Dashboard · Schola" };

// WF-02 · Student home (FR-003, FR-033)
export default async function StudentHome() {
  const user = await requireRole("STUDENT");
  const now = new Date();
  const [{ courses, upcoming }, settings, assigned] = await Promise.all([
    getStudentCourses(user.id, now),
    db.user.findUnique({ where: { id: user.id }, select: { remindersOptIn: true } }),
    assignedFor(user.id),
  ]);
  // Practice still to do, and feedback notes of the last two weeks (FR-041).
  const fromInstructor = assigned
    .filter((item) =>
      item.status === "NOTE"
        ? now.getTime() - item.createdAt.getTime() < 14 * 86_400_000
        : item.status !== "DONE"
    )
    .slice(0, 3);
  const optedIn = settings?.remindersOptIn ?? false;
  const reminders = await syncReminders(user.id, optedIn, upcoming, now);
  const next = upcoming[0];

  return (
    <>
      <PageHeader
        title={`${greeting(now)}, ${user.name.split(" ")[0]}`}
        subtitle="Here is what is happening in your courses"
        photo="studentHome"
      />
      <p className="-mt-2 mb-4 inline-flex rounded-full border glass-shell px-3.5 py-1 text-sm text-sidebar-muted">
        {courses.length} course{courses.length === 1 ? "" : "s"}
        <span aria-hidden className="mx-2">
          •
        </span>
        {next ? `next assessment ${inDays(next.at, now)}` : "no assessment scheduled"}
      </p>

      <div className="motion-stagger grid gap-4 lg:grid-cols-[1.8fr_1fr]">
        <Card title="Coming up">
          {upcoming.length === 0 ? (
            <EmptyState title="Nothing scheduled">
              Your next quizzes and deadlines will appear here.
            </EmptyState>
          ) : (
            <ul className="divide-y border-y">
              {upcoming.map((item) => (
                <li key={item.id}>
                  <Link
                    href={item.href}
                    className="flex flex-wrap items-center justify-between gap-2 py-3 text-sm outline-none hover:text-primary focus-visible:ring-3 focus-visible:ring-primary/30"
                  >
                    <span className="font-semibold">
                      {item.courseTitle} — {item.title}
                    </span>
                    <Pill tone={item.weakConcepts > 0 ? "blue" : "neutral"}>
                      {dueLabel(item.at, now)} •{" "}
                      {item.weakConcepts > 0
                        ? `${item.weakConcepts} weak concept${item.weakConcepts === 1 ? "" : "s"}`
                        : "no weak concepts"}
                    </Pill>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card title="Reminders">
          <div className="space-y-2">
            {reminders.map((reminder) => (
              <Row key={reminder.id}>
                <Link href={reminder.href} className="min-w-0 flex-1 hover:text-primary">
                  <span className="block font-semibold">{reminder.title}</span>
                  <span className="text-muted-foreground">{reminder.body}</span>
                </Link>
                <form action={dismissReminder}>
                  <input type="hidden" name="id" value={reminder.id} />
                  <button
                    type="submit"
                    className="rounded-md p-1 text-muted-foreground hover:bg-primary/10 hover:text-foreground"
                    aria-label={`Dismiss reminder: ${reminder.body}`}
                  >
                    <X className="size-4" aria-hidden />
                  </button>
                </form>
              </Row>
            ))}
            {reminders.length === 0 && (
              <p className="text-sm text-muted-foreground">
                {optedIn
                  ? "No assessment in the next 48 hours."
                  : "Turn on 48-hour alerts to be reminded before each assessment."}
              </p>
            )}
          </div>
          <Link href="/student/settings" className="mt-4 inline-block">
            <Pill tone={optedIn ? "green" : "neutral"}>
              48-hour alerts {optedIn ? "on" : "off"}
            </Pill>
            <span className="sr-only"> — change in settings</span>
          </Link>
        </Card>
      </div>

      {fromInstructor.length > 0 && (
        <Card title="From your instructor" className="mt-4">
          <AssignedList items={fromInstructor} />
          <Link
            href="/student/practice"
            className="mt-3 inline-block text-sm font-semibold text-primary underline-offset-4 hover:underline"
          >
            See everything your instructors assigned
          </Link>
        </Card>
      )}

      <h2 className="mt-6 mb-3 inline-flex rounded-full border glass-shell px-4 py-1 text-lg">My courses</h2>
      {courses.length === 0 ? (
        <EmptyState title="You are not enrolled in a course yet">
          Your instructor adds you to a course section.
        </EmptyState>
      ) : (
        <div className="motion-stagger grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {courses.map((course) => (
            <StudentCourseCard key={course.sectionId} course={course} />
          ))}
        </div>
      )}
    </>
  );
}
