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
  Row,
  RowLink,
} from "@/components/shared/ui";
import { requireEnrollment } from "@/lib/authz";
import { dateTime, dueLabel, shortDate } from "@/lib/dates";
import { materialHref } from "@/lib/materials";
import { ratingFor } from "@/lib/rating";
import { releasedAssessmentsFor } from "@/server/assessments";
import { getStudyPlan } from "@/server/progress";
import { getStudentCourses } from "@/server/student-courses";

export const metadata: Metadata = { title: "Course overview · Schola" };

// WF-03 · Course overview and study plan (FR-011, FR-026, FR-030).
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
  const plan = await getStudyPlan(course.concepts, comingUp, now);
  const checkPage = `/student/courses/${courseId}/check`;
  const recheck = plan.find((step) => step.kind === "RECHECK");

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
                  id={`concept-${concept.id}`}
                  className="grid scroll-mt-24 grid-cols-[1fr_auto] items-center gap-x-4 gap-y-2 py-4 sm:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)_6.5rem_auto]"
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
        <Card title="Your study plan">
          {plan.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              {course.concepts.length === 0
                ? "Your plan appears once the concept list is published."
                : "Nothing to catch up on: you are Strong on every concept."}
            </p>
          ) : (
            <>
              <ol className="space-y-2">
                {plan.map((step, index) => (
                  <li key={index}>
                    <Row className="items-center">
                      <div className="min-w-0 flex-1">
                        <p>
                          <span className="mr-2 text-muted-foreground">{index + 1}</span>
                          <span className="font-semibold">
                            {step.kind === "PRACTICE"
                              ? step.concept.name
                              : step.kind === "REVIEW"
                                ? `Review ${step.source.label}`
                                : "Recheck understanding"}
                          </span>
                          {step.kind !== "RECHECK" && (
                            <span className="text-muted-foreground"> • {step.minutes} min</span>
                          )}
                        </p>
                        {step.kind === "PRACTICE" && (
                          <p className="mt-0.5 text-xs text-muted-foreground">
                            {step.concept.reasons.join(" · ")}
                          </p>
                        )}
                      </div>
                      {step.kind === "PRACTICE" && (
                        <PracticeButton courseId={courseId} conceptId={step.concept.id} />
                      )}
                      {step.kind === "REVIEW" && (
                        <a
                          href={materialHref(step.source.materialId, step.source.page)}
                          target="_blank"
                          rel="noreferrer"
                          className="font-semibold text-primary underline-offset-4 hover:underline"
                        >
                          Open
                          <span className="sr-only"> {step.source.label} in a new tab</span>
                        </a>
                      )}
                    </Row>
                  </li>
                ))}
              </ol>
              <p className="mt-3 text-xs text-muted-foreground">
                Ordered by how weak you are on a concept, whether your instructor emphasizes it
                (★) and how soon it is assessed.
              </p>
              {recheck && recheck.kind === "RECHECK" && (
                <LinkButton
                  href={`${checkPage}?${recheck.conceptIds.map((id) => `concept=${id}`).join("&")}`}
                  className="mt-4 min-w-36"
                >
                  Re-check
                </LinkButton>
              )}
            </>
          )}
        </Card>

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
                <li key={item.id} id={`upcoming-${item.id}`} className="scroll-mt-24 text-sm">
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
