import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PracticeButton } from "@/components/shared/practice-button";
import {
  Card,
  EmphasisStar,
  LinkButton,
  PageHeader,
  RatingBadge,
} from "@/components/shared/ui";
import { formatPoints } from "@/lib/assessments";
import { listWords } from "@/lib/ai/text";
import { requireRole } from "@/lib/authz";
import { shortDate } from "@/lib/dates";
import { SMALL_GROUP_MESSAGE } from "@/lib/privacy";
import { ratingFor } from "@/lib/rating";
import { getStudentBreakdown } from "@/server/assessments";

export const metadata: Metadata = { title: "Assessment results · Schola" };

// WF-05 · Assessment breakdown (FR-020, FR-021).
export default async function AssessmentBreakdownPage({
  params,
}: {
  params: Promise<{ assessmentId: string }>;
}) {
  const { assessmentId } = await params;
  const user = await requireRole("STUDENT");
  const result = await getStudentBreakdown(user.id, assessmentId);
  if (!result) notFound();

  const gaps = [...result.rows]
    .filter((row) => ratingFor(row.percent) === "WEAK")
    .sort((a, b) => b.lost - a.lost);
  const summary =
    gaps.length === 0
      ? result.rows.every((row) => row.lost === 0)
        ? "You lost no points. Keep it up."
        : "No concept is rated Weak. Review the small slips below."
      : `The largest gap${gaps.length === 1 ? " is" : "s are"} ${listWords(
          gaps.slice(0, 3).map((row) => row.conceptName)
        )}. Review the mapped source slides and practise ${gaps.length === 1 ? "it" : "them"}.`;

  return (
    <>
      <PageHeader
        title={`${result.title} • Results`}
        subtitle={`Understanding what cost you points · ${result.course.title} · ${shortDate(result.scheduledAt)}`}
        back={{ href: `/student/courses/${result.course.id}`, label: result.course.title }}
      />

      <div className="grid gap-4 sm:grid-cols-[13rem_1fr]">
        <Card>
          <p className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
            Your score
          </p>
          <p className="mt-2 text-5xl font-bold text-primary">
            {result.percent === null ? "—" : `${result.percent}%`}
          </p>
        </Card>
        <Card title="Why you lost points">
          <p className="text-sm">{summary}</p>
        </Card>
      </div>

      <Card className="mt-4">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[46rem] text-sm">
            <caption className="sr-only">Points lost, rating and reason for each concept</caption>
            <thead>
              <tr className="border-b text-left text-xs tracking-wide text-muted-foreground uppercase">
                <th scope="col" className="py-2 pr-3 font-semibold">
                  Concept
                </th>
                <th scope="col" className="py-2 pr-3 font-semibold">
                  Points lost
                </th>
                <th scope="col" className="py-2 pr-3 font-semibold">
                  Rating
                </th>
                <th scope="col" className="py-2 pr-3 font-semibold">
                  Reason
                </th>
                <th scope="col" className="py-2 pr-3 font-semibold">
                  Section average
                </th>
                <th scope="col" className="py-2 font-semibold">
                  <span className="sr-only">Next step</span>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {result.rows.map((row) => (
                <tr key={row.conceptId}>
                  <th scope="row" className="py-4 pr-3 text-left font-semibold">
                    <span className="flex items-center gap-1.5">
                      {row.emphasized && <EmphasisStar />}
                      {row.conceptName}
                    </span>
                  </th>
                  <td className="py-4 pr-3 whitespace-nowrap">
                    {formatPoints(row.lost)} / {formatPoints(row.max)}
                  </td>
                  <td className="py-4 pr-3">
                    <RatingBadge value={row.percent} />
                  </td>
                  <td className="py-4 pr-3">{row.reason}</td>
                  <td className="py-4 pr-3 whitespace-nowrap text-muted-foreground">
                    {row.sectionPercent === null ? (
                      <span title={SMALL_GROUP_MESSAGE}>Hidden</span>
                    ) : (
                      `${row.sectionPercent}% of points`
                    )}
                  </td>
                  <td className="py-4">
                    <div className="flex flex-wrap justify-end gap-2">
                      {/* FR-026: a concept rated Weak here leads straight into practice. */}
                      {ratingFor(row.percent) === "WEAK" && (
                        <PracticeButton
                          courseId={result.course.id}
                          conceptId={row.conceptId}
                          variant="default"
                        />
                      )}
                      <LinkButton
                        href={`/student/courses/${result.course.id}/check?concept=${row.conceptId}`}
                        variant="outline"
                      >
                        Check understanding
                      </LinkButton>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {!result.sectionAggregateShown && (
          <p className="mt-3 text-xs text-muted-foreground">
            Section averages are hidden: fewer than 5 students have scores for this assessment.
          </p>
        )}
      </Card>
    </>
  );
}
