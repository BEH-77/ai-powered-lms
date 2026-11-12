import type { Metadata } from "next";
import { PracticeButton } from "@/components/shared/practice-button";
import {
  Card,
  EmphasisStar,
  EmptyState,
  LinkButton,
  Meter,
  PageHeader,
  Pill,
  RatingBadge,
  RowLink,
} from "@/components/shared/ui";
import { requireEnrollment } from "@/lib/authz";
import { dateTime, dueLabel, shortDate } from "@/lib/dates";
import { ratingFor } from "@/lib/rating";
import { releasedAssessmentsFor } from "@/server/assessments";
import { getStudentCourses } from "@/server/student-courses";

export const metadata: Metadata = { title: "Course overview · Schola" };

// WF-03 · Course overview. The study plan and re-check arrive in Phase 11 (#12).
export default async function StudentCoursePage({
  params,
}: {
  params: Promise<{ courseId: string }>;
}) {
  const { courseId } = await params;
  const { user } = await requireEnrollment(courseId);
  const now = new Date();
  const [{ courses, upcoming }, results] = await Promise.all([
    getStudentCourses(user.id, now),
    releasedAssessmentsFor(user.id, courseId),
  ]);
  const course = courses.find((c) => c.courseId === courseId)!;
  const comingUp = upcoming.filter((item) => item.courseId === courseId);

  return (
    <>
      <PageHeader
        title={course.courseTitle}
        subtitle="Concept-level overview and next steps"
        back={{ href: "/student/courses", label: "My courses" }}
        actions={
          <LinkButton href={`/student/courses/${courseId}/check`}>
            Check your understanding
          </LinkButton>
        }
      />

      <div className="grid gap-4 lg:grid-cols-[1.8fr_1fr]">
        <Card title="Where you stand">
          {course.concepts.length === 0 ? (
            <EmptyState title="No concepts published yet">
              Your instructor has not published the concept list for this course.
            </EmptyState>
          ) : (
            <ul className="divide-y">
              {course.concepts.map((concept) => (
                <li
                  key={concept.id}
                  className="grid grid-cols-[1fr_auto] items-center gap-x-4 gap-y-2 py-4 sm:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)_6.5rem_auto]"
                >
                  <span className="flex items-center gap-1.5 font-semibold">
                    {concept.emphasized && <EmphasisStar />}
                    {concept.name}
                  </span>
                  <Meter
                    className="col-span-2 row-start-2 sm:col-span-1 sm:row-start-auto"
                    value={concept.mastery}
                    label={`Mastery of ${concept.name}`}
                  />
                  <span className="justify-self-end sm:justify-self-start">
                    <RatingBadge value={concept.mastery} />
                  </span>
                  {/* FR-026: practice starts from the concept, first of all from a Weak one. */}
                  <span className="col-span-2 justify-self-end sm:col-span-1">
                    <PracticeButton
                      courseId={courseId}
                      conceptId={concept.id}
                      variant={
                        concept.mastery !== null && ratingFor(concept.mastery) === "WEAK"
                          ? "default"
                          : "outline"
                      }
                    />
                  </span>
                </li>
              ))}
            </ul>
          )}
          <p className="mt-3 text-xs text-muted-foreground">
            ★ marks concepts your instructor emphasizes.
          </p>
        </Card>

        <div className="space-y-4">
        <Card title="Assessment results">
          {results.length === 0 ? (
            <p className="text-sm text-muted-foreground">No results released yet.</p>
          ) : (
            <ul className="space-y-2">
              {results.map((result) => (
                <li key={result.id}>
                  <RowLink href={`/student/assessments/${result.id}`}>
                    <span>
                      <span className="font-semibold">{result.title}</span>
                      <span className="text-muted-foreground"> · {shortDate(result.scheduledAt)}</span>
                    </span>
                    <span className="font-semibold text-primary">
                      {result.percent === null ? "—" : `${result.percent}%`}
                    </span>
                  </RowLink>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card title="Coming up">
          {comingUp.length === 0 ? (
            <p className="text-sm text-muted-foreground">Nothing scheduled in this course.</p>
          ) : (
            <ul className="space-y-3">
              {comingUp.map((item) => (
                <li key={item.id} className="text-sm">
                  <p className="flex flex-wrap items-center justify-between gap-2 font-semibold">
                    {item.title}
                    <Pill>{dueLabel(item.at, now)}</Pill>
                  </p>
                  <p className="text-muted-foreground">
                    {dateTime(item.at)} ·{" "}
                    {item.weakConcepts > 0
                      ? `covers ${item.weakConcepts} of your weak concepts`
                      : "no weak concepts covered"}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </Card>
        </div>
      </div>
    </>
  );
}
