import type { Metadata } from "next";
import Link from "next/link";
import { X } from "lucide-react";
import { AssignedList } from "@/components/shared/assigned-list";
import { CourseLedger } from "@/components/shared/course-card";
import { Card, EmptyState, PageHeader, Pill, Row, RowLink } from "@/components/shared/ui";
import { requireRole } from "@/lib/authz";
import { db } from "@/lib/db";
import { dateTime, dueLabel, greeting, inDays, shortDate } from "@/lib/dates";
import { RowText } from "@/components/shared/layout";
import { STUDENT_STATE_LABEL } from "@/lib/submissions";
import { studentAssignments } from "@/server/submissions";
import { releasedAssessmentsFor } from "@/server/assessments";
import { assignedFor } from "@/server/assigned-practice";
import { getStudentCourses, syncReminders } from "@/server/student-courses";
import { dismissReminder } from "./settings/actions";

export const metadata: Metadata = { title: "Dashboard · Schola" };

const weakLabel = (count: number) =>
  count > 0 ? `${count} weak concept${count === 1 ? "" : "s"}` : "no weak concepts";

// WF-02 · Student home (FR-003, FR-033)
export default async function StudentHome() {
  const user = await requireRole("STUDENT");
  const now = new Date();
  const [{ courses, upcoming }, settings, assigned, assignments, assessments] = await Promise.all([
    getStudentCourses(user.id, now),
    db.user.findUnique({ where: { id: user.id }, select: { remindersOptIn: true } }),
    assignedFor(user.id),
    studentAssignments(user.id, now),
    releasedAssessmentsFor(user.id),
  ]);
  const fromInstructor = assigned.slice(0, 3);
  const courseTitles = new Map(courses.map((course) => [course.courseId, course.courseTitle]));
  const grades = [
    ...assignments.flatMap((row) => row.releasedAt && row.score !== null ? [{
      title: row.title,
      course: row.courseTitle,
      releasedAt: row.releasedAt,
      score: `${row.score} / ${row.points}`,
      href: `/student/assignments?open=${row.id}`,
    }] : []),
    ...assessments.map((row) => ({
      title: row.title,
      course: courseTitles.get(row.courseId) ?? "",
      releasedAt: row.releasedAt,
      score: row.percent === null ? "See result" : `${row.percent}%`,
      href: `/student/assessments/${row.id}`,
    })),
  ].sort((a, b) => b.releasedAt.getTime() - a.releasedAt.getTime() || a.href.localeCompare(b.href));
  const optedIn = settings?.remindersOptIn ?? false;
  const reminders = await syncReminders(user.id, optedIn, upcoming, now);
  const next = upcoming[0];
  const quizzes = upcoming.filter((item) => item.kind === "ASSESSMENT");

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
            {next ? (
              <Link href={next.href} className="font-semibold hover:text-primary hover:underline">
                {next.title} {next.kind === "ASSIGNMENT" ? "due " : ""}{inDays(next.at, now)}
              </Link>
            ) : "nothing scheduled"}
          </p>
        }
      />

      <div className="motion-stagger grid items-start gap-stack lg:grid-cols-[minmax(0,1.65fr)_minmax(0,1fr)]">
        <div className="grid min-w-0 gap-stack">
          <Card title="Recent grades">
            {grades.length ? (
              <ol>
                {grades.slice(0, 3).map((grade) => (
                  <li key={grade.href}>
                    <RowLink href={grade.href}>
                      <RowText title={grade.title} detail={`${grade.course} · Released ${shortDate(grade.releasedAt)}`} />
                      <span className="num font-heading text-xl">{grade.score}</span>
                    </RowLink>
                  </li>
                ))}
              </ol>
            ) : (
              <p className="text-sm text-muted-foreground">Your grades will appear here when your instructors release them.</p>
            )}
          </Card>

          <Card title="Assignment deadlines" action={
            <Link href="/student/assignments" className="text-sm font-semibold text-primary hover:underline">All assignments</Link>
          }>
            {assignments.length ? (
              <ul>
                {assignments.slice(0, 4).map((item) => (
                  <li key={item.id}>
                    <RowLink href={`/student/assignments?open=${item.id}`}>
                      <RowText title={item.title} detail={`${item.courseCode} · Due ${dateTime(item.dueAt)}`} />
                      <Pill tone={item.state === "ACTIVE" ? "amber" : "neutral"}>
                        {item.state === "ACTIVE" ? dueLabel(item.dueAt, now) : STUDENT_STATE_LABEL[item.state]}
                      </Pill>
                    </RowLink>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-muted-foreground">Your instructors haven’t published any assignments yet.</p>
            )}
          </Card>
        </div>

        <div className="grid min-w-0 gap-stack">
          <Card title="From your instructor" action={
            <Link href="/student/practice" className="text-sm font-semibold text-primary hover:underline">All updates</Link>
          }>
            {fromInstructor.length ? <AssignedList items={fromInstructor} /> : (
              <p className="text-sm text-muted-foreground">Notes and practice from your instructors will appear here.</p>
            )}
          </Card>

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

          {quizzes.length > 0 && (
            <Card title="Upcoming assessments">
              <ul>
                {quizzes.map((item) => (
                  <li key={item.id}>
                    <RowLink href={item.href}>
                      <RowText title={item.title} detail={`${item.courseTitle} · ${dateTime(item.at)}`} />
                      <Pill tone={item.weakConcepts ? "blue" : "neutral"}>{weakLabel(item.weakConcepts)}</Pill>
                    </RowLink>
                  </li>
                ))}
              </ul>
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
