import type { Metadata } from "next";
import Link from "next/link";
import { WeekChart } from "@/components/shared/week-chart";
import {
  BUTTON_SIZE,
  Card,
  EmphasisStar,
  EmptyState,
  LinkButton,
  PageHeader,
  Pill,
  RatingBadge,
  Row,
  RowLink,
  param,
} from "@/components/shared/ui";
import { buttonVariants } from "@/components/ui/button";
import { requireRole } from "@/lib/authz";
import { shortDate } from "@/lib/dates";
import { logDay, summarizeSession } from "@/lib/practice-history";
import { cn } from "@/lib/utils";
import { enrolledSections } from "@/server/access";
import { getCheckComparisons, getPracticeHistory, getProgress } from "@/server/progress";

export const metadata: Metadata = { title: "Progress · Schola" };

const LOG_ENTRIES = 8;

// WF-07 · Progress and practice log (FR-029, FR-031, FR-032).
export default async function ProgressPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await requireRole("STUDENT");
  const query = await searchParams;
  const sections = await enrolledSections(user.id);
  // Only the student's own courses can be chosen; anything else falls back to the first.
  const course = sections.find((s) => s.courseId === param(query.course)) ?? sections[0];
  const now = new Date();

  if (!course) {
    return (
      <>
        <PageHeader title="Your learning progress" subtitle="See improvement across concepts" />
        <Card>
          <EmptyState title="No courses yet">
            You are not enrolled in a course. Your instructor adds you from the class roster.
          </EmptyState>
        </Card>
      </>
    );
  }

  const [progress, checks, history] = await Promise.all([
    getProgress(user.id, course.courseId, now),
    getCheckComparisons(user.id, course.courseId),
    getPracticeHistory(user.id, LOG_ENTRIES),
  ]);
  const improved = progress.concepts.filter((c) => c.trend.improvedFromWeak);
  const checkPage = `/student/courses/${course.courseId}/check`;

  return (
    <>
      <PageHeader title="Your learning progress" subtitle="See improvement across concepts" />

      {sections.length > 1 && (
        <nav aria-label="Course" className="mb-4 flex flex-wrap gap-2">
          {sections.map((section) => {
            const active = section.courseId === course.courseId;
            return (
              <Link
                key={section.courseId}
                href={`/student/progress?course=${section.courseId}`}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "motion-lift rounded-full border px-3.5 py-1.5 text-sm outline-none focus-visible:ring-3 focus-visible:ring-primary/30",
                  // Opaque, so the chip reads the same over any part of the campus background.
                  active
                    ? "border-primary bg-sidebar-accent font-semibold text-sidebar-accent-foreground"
                    : "border-border bg-card hover:border-primary/40"
                )}
              >
                {section.courseTitle}
              </Link>
            );
          })}
        </nav>
      )}

      <Card title="Mastery by concept">
        {progress.concepts.length === 0 ? (
          <EmptyState title="No concepts published yet">
            Your instructor has not published the concept list for this course.
          </EmptyState>
        ) : (
          <>
            <p className="-mt-2 mb-6 text-sm text-muted-foreground">
              Your average mastery across the {progress.concepts.length} concepts of{" "}
              {course.courseTitle}, at the end of each of the last {progress.weeks.length} weeks.
            </p>
            <WeekChart
              caption={`Average mastery in ${course.courseTitle} per week`}
              bars={progress.weeks.map((week) => ({
                label: week.label,
                range: `${shortDate(week.start)} – ${shortDate(week.end)}`,
                value: week.average,
              }))}
            />
          </>
        )}
      </Card>

      <div className="mt-4 grid items-start gap-4 lg:grid-cols-[1.4fr_1fr]">
        <Card title="Concept progress">
          {improved.length > 0 && (
            <p className="-mt-2 mb-3 text-sm text-muted-foreground">
              {improved.length} concept{improved.length === 1 ? " has" : "s have"} moved up from
              Weak.
            </p>
          )}
          <ul className="space-y-2">
            {progress.concepts.map((concept) => (
              <li key={concept.id}>
                <Row
                  className={cn(
                    "items-start",
                    concept.trend.improvedFromWeak && "border-ok-line bg-ok-soft"
                  )}
                >
                  <div className="min-w-0 flex-1">
                    <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
                      <span className="flex items-center gap-1.5 font-semibold">
                        {concept.emphasized && <EmphasisStar />}
                        {concept.name}
                      </span>
                      <RatingBadge value={concept.trend.latest} />
                      {concept.trend.note && (
                        <Pill tone="green">
                          <span aria-hidden>↑</span> {concept.trend.note}
                        </Pill>
                      )}
                    </p>
                    {concept.trend.latest !== null && (
                      <p className="num mt-1 text-muted-foreground">
                        {concept.trend.first} → {concept.trend.latest} / 100
                        {concept.trend.change !== null && concept.trend.change !== 0 && (
                          <>
                            {" "}
                            ({concept.trend.change > 0 ? "+" : "−"}
                            {Math.abs(concept.trend.change)} since the first measurement)
                          </>
                        )}
                      </p>
                    )}
                    <details className="mt-1.5">
                      <summary className="cursor-pointer font-semibold text-primary">
                        Past measurements
                        <span className="sr-only"> of {concept.name}</span>
                      </summary>
                      {concept.measurements.length === 0 ? (
                        <p className="mt-1 text-muted-foreground">Not measured yet.</p>
                      ) : (
                        <ol className="mt-1.5 space-y-1">
                          {concept.measurements.map((m, index) => (
                            <li key={index} className="flex flex-wrap items-center gap-x-2">
                              <span className="num w-14 text-muted-foreground">{shortDate(m.at)}</span>
                              <span className="num w-16 font-medium">{m.value} / 100</span>
                              <RatingBadge value={m.value} />
                              <span className="text-muted-foreground">{m.source}</span>
                            </li>
                          ))}
                          {concept.measurementCount > concept.measurements.length && (
                            <li className="text-muted-foreground">
                              … and {concept.measurementCount - concept.measurements.length}{" "}
                              earlier
                            </li>
                          )}
                        </ol>
                      )}
                    </details>
                  </div>
                </Row>
              </li>
            ))}
          </ul>
        </Card>

        <div className="space-y-4">
          <Card title="Practice log">
            {history.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                Your practice sessions and understanding checks appear here.
              </p>
            ) : (
              <ul className="space-y-2">
                {history.map((session) => {
                  const summary = summarizeSession(session);
                  return (
                    <li key={session.id}>
                      <RowLink
                        href={
                          session.kind === "CHECK"
                            ? `/student/check/${session.id}`
                            : `/student/practice/${session.id}`
                        }
                      >
                        <span className="min-w-0">
                          <span className="text-muted-foreground">
                            {logDay(session.startedAt, now)} •{" "}
                          </span>
                          <span className="font-semibold">{summary.title}</span>
                          <span className="text-muted-foreground"> • {summary.detail}</span>
                        </span>
                      </RowLink>
                    </li>
                  );
                })}
              </ul>
            )}
            {/* A plain link: the file is produced by the server and downloaded. */}
            <a
              href="/student/progress/export"
              download
              className={cn(
                buttonVariants({ variant: "outline" }),
                BUTTON_SIZE,
                "mt-4 bg-card text-primary"
              )}
            >
              Export PDF
              <span className="sr-only"> of your full practice history</span>
            </a>
            <p className="mt-2 text-xs text-muted-foreground">
              The PDF lists every session in all your courses with its date, concepts, answers and
              hints.
            </p>
          </Card>

          <Card title="Checks: before and after">
            {checks.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                Take an understanding check, then repeat it later to compare your ratings.
              </p>
            ) : (
              <ul className="space-y-3">
                {checks.map((check) => (
                  <li key={check.conceptId} className="text-sm">
                    <p className="font-semibold">{check.conceptName}</p>
                    <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1">
                      {check.previous === null ? (
                        <span className="text-muted-foreground">Checked once</span>
                      ) : (
                        <>
                          <span className="sr-only">Previous rating: </span>
                          <RatingBadge value={check.previous} />
                          <span aria-hidden>→</span>
                        </>
                      )}
                      <span className="sr-only">Latest rating: </span>
                      <RatingBadge value={check.latest} />
                      {check.direction === "UP" && <Pill tone="green">improved</Pill>}
                      {check.direction === "DOWN" && <Pill tone="amber">dropped</Pill>}
                    </p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      {check.previousAt ? `${shortDate(check.previousAt)} → ` : ""}
                      {shortDate(check.latestAt)}
                      {check.previous === null ? " · repeat the check to compare" : ""}
                    </p>
                  </li>
                ))}
              </ul>
            )}
            <LinkButton
              href={
                checks.length === 0
                  ? checkPage
                  : `${checkPage}?${checks
                      .slice(0, 6)
                      .map((c) => `concept=${c.conceptId}`)
                      .join("&")}`
              }
              className="mt-4"
            >
              {checks.length === 0 ? "Check your understanding" : "Repeat the check"}
            </LinkButton>
          </Card>
        </div>
      </div>
    </>
  );
}
