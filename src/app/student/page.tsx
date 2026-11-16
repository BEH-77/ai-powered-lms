import type { Metadata } from "next";
import Link from "next/link";
import { X } from "lucide-react";
import { AssignedList } from "@/components/shared/assigned-list";
import { CourseLedger } from "@/components/shared/course-card";
import { Card, EmptyState, PageHeader, Pill, Row } from "@/components/shared/ui";
import { requireRole } from "@/lib/authz";
import { db } from "@/lib/db";
import { dueLabel, greeting, inDays } from "@/lib/dates";
import { assignedFor } from "@/server/assigned-practice";
import { getStudentCourses, syncReminders } from "@/server/student-courses";
import { dismissReminder } from "./settings/actions";

export const metadata: Metadata = { title: "Dashboard · Schola" };

const weakLabel = (count: number) =>
  count > 0 ? `${count} weak concept${count === 1 ? "" : "s"}` : "no weak concepts";

// WF-02 · Student home (FR-003, FR-033)
// Design v3: the next deadline leads; reminders and the instructor's notes
// sit beside it; courses are one ledger, not a grid of identical cards.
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
  const [next, ...later] = upcoming;

  return (
    <>
      <PageHeader
        title={`${greeting(now)}, ${user.name.split(" ")[0]}`}
        subtitle="Here is what is happening in your courses"
        photo="studentHome"
        meta={
          <p>
            {courses.length} course{courses.length === 1 ? "" : "s"}
            <span aria-hidden className="mx-2">
              ·
            </span>
            {next ? `next assessment ${inDays(next.at, now)}` : "no assessment scheduled"}
          </p>
        }
      />

      <div className="motion-stagger grid items-start gap-stack lg:grid-cols-[minmax(0,1.65fr)_minmax(0,1fr)]">
        <Card title="Coming up">
          {!next ? (
            <EmptyState title="Nothing scheduled">
              Your next quizzes and deadlines will appear here.
            </EmptyState>
          ) : (
            <>
              {/* The next deadline, set large: what to prepare first. */}
              <Link
                href={next.href}
                className="group block rounded-lg bg-primary/5 px-5 py-5 outline-none transition-colors hover:bg-primary/10 focus-visible:ring-3 focus-visible:ring-primary/30"
              >
                <span className="eyebrow block">{next.courseTitle}</span>
                <span className="mt-1 block font-heading text-2xl leading-tight transition-colors group-hover:text-primary">
                  {next.title}
                </span>
                <span className="num mt-3 flex flex-wrap items-baseline gap-x-4 gap-y-1 text-sm">
                  <span className="font-semibold">{dueLabel(next.at, now)}</span>
                  <span className={next.weakConcepts > 0 ? "text-ornament-ink" : "text-muted-foreground"}>
                    {weakLabel(next.weakConcepts)}
                  </span>
                </span>
              </Link>
              {later.length > 0 && (
                <ul className="mt-2">
                  {later.map((item) => (
                    <li key={item.id} className="border-b last:border-b-0">
                      <Link
                        href={item.href}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-md px-2 py-3 text-sm outline-none transition-colors hover:bg-primary/5 focus-visible:ring-3 focus-visible:ring-primary/30"
                      >
                        <span className="font-semibold">
                          {item.courseTitle} — {item.title}
                        </span>
                        <Pill tone={item.weakConcepts > 0 ? "blue" : "neutral"}>
                          {dueLabel(item.at, now)} • {weakLabel(item.weakConcepts)}
                        </Pill>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </>
          )}
        </Card>

        <div className="grid gap-stack">
          <Card title="Reminders">
            <div>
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
                      className="rounded-md p-1 text-muted-foreground transition-colors hover:bg-primary/10 hover:text-foreground"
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

          {fromInstructor.length > 0 && (
            <Card title="From your instructor">
              <AssignedList items={fromInstructor} />
              <Link
                href="/student/practice"
                className="mt-3 inline-block text-sm font-semibold text-primary hover:underline"
              >
                See everything your instructors assigned
              </Link>
            </Card>
          )}
        </div>
      </div>

      <Card title="My courses" className="mt-stack">
        {courses.length === 0 ? (
          <EmptyState title="You are not enrolled in a course yet">
            Your instructor adds you to a course section.
          </EmptyState>
        ) : (
          <CourseLedger courses={courses} />
        )}
      </Card>
    </>
  );
}
