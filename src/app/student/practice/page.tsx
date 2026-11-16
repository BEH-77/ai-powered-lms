import type { Metadata } from "next";
import { AssignedList } from "@/components/shared/assigned-list";
import { PracticeButton } from "@/components/shared/practice-button";
import {
  Card,
  EmphasisStar,
  EmptyState,
  Flash,
  PageHeader,
  Pill,
  RatingBadge,
  RowLink,
  param,
} from "@/components/shared/ui";
import { requireRole } from "@/lib/authz";
import { shortDate } from "@/lib/dates";
import { assignedFor } from "@/server/assigned-practice";
import { practiceOverview } from "@/server/practice";

export const metadata: Metadata = { title: "Practice · Schola" };

// WF-06, entry · Choose a concept to practise, or continue a session.
export default async function PracticeHomePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await requireRole("STUDENT");
  const query = await searchParams;
  const [{ courses, sessions }, assigned] = await Promise.all([
    practiceOverview(user.id),
    assignedFor(user.id),
  ]);
  const open = sessions.filter((s) => !s.finished);
  const finished = sessions.filter((s) => s.finished);

  return (
    <>
      <PageHeader title="Practice" subtitle="Targeted exercises from your professor’s notes" />
      <Flash notice={param(query.notice)} error={param(query.error)} />

      <div className="grid items-start gap-4 lg:grid-cols-[1.8fr_1fr]">
        <div className="space-y-4">
          {/* FR-041: practice and feedback notes given by the instructor. */}
          {assigned.length > 0 && (
            <Card title="From your instructor">
              <AssignedList items={assigned} />
            </Card>
          )}
          {courses.length === 0 && (
            <Card>
              <EmptyState title="No courses yet">
                You are not enrolled in a course. Your instructor adds you from the class roster.
              </EmptyState>
            </Card>
          )}
          {courses.map((course) => (
            <Card key={course.courseId} title={course.courseTitle}>
              {course.concepts.length === 0 ? (
                <EmptyState title="No concepts published yet">
                  Your instructor has not published the concept list for this course.
                </EmptyState>
              ) : (
                <ul className="divide-y">
                  {course.concepts.map((concept) => (
                    <li
                      key={concept.id}
                      className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-3"
                    >
                      <div className="min-w-0">
                        <p className="flex items-center gap-1.5 font-semibold">
                          {concept.emphasized && <EmphasisStar />}
                          {concept.name}
                        </p>
                        <p className="text-sm text-muted-foreground">
                          {concept.questions === 0
                            ? "No approved questions yet"
                            : `${concept.questions} question${concept.questions === 1 ? "" : "s"}`}
                        </p>
                      </div>
                      <div className="flex items-center gap-3">
                        <RatingBadge value={concept.mastery} />
                        <PracticeButton
                          courseId={course.courseId}
                          conceptId={concept.id}
                          disabled={concept.questions === 0}
                        />
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          ))}
        </div>

        <div className="space-y-4">
          <Card title="Continue">
            {open.length === 0 ? (
              <p className="text-sm text-muted-foreground">No practice session in progress.</p>
            ) : (
              <ul className="space-y-2">
                {open.map((session) => (
                  <li key={session.id}>
                    <RowLink href={`/student/practice/${session.id}`}>
                      <span>
                        <span className="font-semibold">{session.conceptName}</span>
                        <span className="text-muted-foreground"> · {session.courseTitle}</span>
                      </span>
                      <Pill>{session.answered} answered</Pill>
                    </RowLink>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <Card title="Recent sessions">
            {finished.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                Finished practice sessions appear here.
              </p>
            ) : (
              <ul className="space-y-2">
                {finished.map((session) => (
                  <li key={session.id}>
                    <RowLink href={`/student/practice/${session.id}`}>
                      <span>
                        <span className="font-semibold">{session.conceptName}</span>
                        <span className="text-muted-foreground">
                          {" "}
                          · {shortDate(session.startedAt)}
                        </span>
                      </span>
                      <span className="num text-muted-foreground">
                        {session.correct} of {session.answered} correct
                      </span>
                    </RowLink>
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
