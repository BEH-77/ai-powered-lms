import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { CourseTabs } from "@/components/shared/course-tabs";
import { SubmitButton } from "@/components/shared/submit-button";
import {
  Card,
  EmptyState,
  Field,
  Flash,
  PageHeader,
  Pill,
  inputClass,
} from "@/components/shared/ui";
import { formatPoints } from "@/lib/assessments";
import { requireCourseInstructor } from "@/lib/authz";
import { dateTime } from "@/lib/dates";
import { db } from "@/lib/db";
import { SMALL_GROUP_MESSAGE } from "@/lib/privacy";
import { getAssessmentAdmin } from "@/server/assessments";
import { importScoresAction, releaseAssessmentAction, saveMappingAction } from "../actions";

export const metadata: Metadata = { title: "Assessment scores · Schola" };

// Instructor: import scores, map questions to concepts, release (FR-019).
export default async function AssessmentDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ courseId: string; assessmentId: string }>;
  searchParams: Promise<{ notice?: string; error?: string }>;
}) {
  const { courseId, assessmentId } = await params;
  await requireCourseInstructor(courseId);
  const { notice, error } = await searchParams;
  const [assessment, concepts] = await Promise.all([
    getAssessmentAdmin(courseId, assessmentId),
    db.concept.findMany({
      where: { courseId, status: "PUBLISHED" },
      orderBy: { createdAt: "asc" },
      select: { id: true, name: true },
    }),
  ]);
  if (!assessment) notFound();
  const released = assessment.releasedAt !== null;
  const unmapped = assessment.questions.filter((q) => q.conceptId === null).length;
  const canRelease = !released && assessment.studentsWithScores > 0 && unmapped === 0;
  const total = assessment.questions.reduce((sum, q) => sum + q.maxPoints, 0);

  return (
    <>
      <PageHeader
        title={assessment.title}
        subtitle={`${assessment.section.name} · ${dateTime(assessment.scheduledAt)}`}
        back={{ href: `/instructor/courses/${courseId}/assessments`, label: "Assessments" }}
        actions={
          released ? (
            <Pill tone="green">Released {dateTime(assessment.releasedAt!)}</Pill>
          ) : (
            <Pill tone="amber">Not released: students cannot see results</Pill>
          )
        }
      />
      <CourseTabs courseId={courseId} current="assessments" />
      <Flash notice={notice} error={error} />

      <div className="grid items-start gap-4 lg:grid-cols-[1fr_1.6fr]">
        <div className="space-y-4">
          <Card title="1. Import scores (CSV)">
            {released ? (
              <p className="text-sm text-muted-foreground">
                Scores are locked because the results are released.
              </p>
            ) : (
              <form action={importScoresAction} className="space-y-4">
                <input type="hidden" name="courseId" value={courseId} />
                <input type="hidden" name="assessmentId" value={assessment.id} />
                <Field
                  label="Scores file"
                  htmlFor="file"
                  hint='First row: "email, Q1, Q2, …". One row per student with the points per question. An optional row starting with "max" gives the maximum points.'
                >
                  <input
                    id="file"
                    name="file"
                    type="file"
                    accept=".csv,text/csv"
                    required
                    className={`${inputClass} file:mr-3 file:rounded-md file:border-0 file:bg-primary/10 file:px-3 file:py-1 file:text-sm file:font-semibold file:text-primary`}
                  />
                </Field>
                <SubmitButton pendingLabel="Importing…">Import scores</SubmitButton>
              </form>
            )}
            <p className="mt-4 text-sm text-muted-foreground">
              {assessment.studentsWithScores} of {assessment.section.size} students have scores.
            </p>
          </Card>

          <Card title="3. Release results">
            <p className="text-sm text-muted-foreground">
              Releasing shows each student their own score, the points lost per concept and a
              short reason. Class averages stay hidden for groups under five students.
            </p>
            <form action={releaseAssessmentAction} className="mt-4">
              <input type="hidden" name="courseId" value={courseId} />
              <input type="hidden" name="assessmentId" value={assessment.id} />
              <SubmitButton disabled={!canRelease} pendingLabel="Releasing…">
                {released ? "Released" : "Release results"}
              </SubmitButton>
            </form>
            {!released && !canRelease && (
              <p className="mt-2 text-xs text-muted-foreground">
                {assessment.studentsWithScores === 0
                  ? "Import the scores first."
                  : `${unmapped} question${unmapped === 1 ? " is" : "s are"} not mapped to a concept yet.`}
              </p>
            )}
          </Card>
        </div>

        <Card
          title="2. Map questions to concepts"
          action={
            assessment.questions.length > 0 ? (
              <Pill tone="neutral">
                {assessment.questions.length} questions · {formatPoints(total)} points
              </Pill>
            ) : undefined
          }
        >
          {assessment.questions.length === 0 ? (
            <EmptyState title="No questions yet">
              Questions are created from the columns of the scores file.
            </EmptyState>
          ) : (
            <form action={saveMappingAction}>
              <input type="hidden" name="courseId" value={courseId} />
              <input type="hidden" name="assessmentId" value={assessment.id} />
              <div className="overflow-x-auto">
                <table className="w-full min-w-[30rem] text-sm">
                  <thead>
                    <tr className="border-b text-left text-xs tracking-wide text-muted-foreground uppercase">
                      <th scope="col" className="py-2 pr-3 font-semibold">
                        Question
                      </th>
                      <th scope="col" className="py-2 pr-3 font-semibold">
                        Max points
                      </th>
                      <th scope="col" className="py-2 pr-3 font-semibold">
                        Concept tested
                      </th>
                      <th scope="col" className="py-2 font-semibold">
                        Class average
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {assessment.questions.map((question) => (
                      <tr key={question.id}>
                        <th scope="row" className="py-2.5 pr-3 text-left font-semibold">
                          {question.label}
                          <input type="hidden" name="questionId" value={question.id} />
                        </th>
                        <td className="py-2.5 pr-3">
                          <input
                            name={`max-${question.id}`}
                            aria-label={`Maximum points for ${question.label}`}
                            inputMode="decimal"
                            defaultValue={formatPoints(question.maxPoints)}
                            disabled={released}
                            className={`${inputClass} w-20`}
                          />
                        </td>
                        <td className="py-2.5 pr-3">
                          <select
                            name={`concept-${question.id}`}
                            aria-label={`Concept tested by ${question.label}`}
                            defaultValue={question.conceptId ?? ""}
                            disabled={released}
                            className={inputClass}
                          >
                            <option value="">Not mapped</option>
                            {concepts.map((concept) => (
                              <option key={concept.id} value={concept.id}>
                                {concept.name}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="py-2.5 text-muted-foreground">
                          {question.scoreCount === 0 ? (
                            "—"
                          ) : question.averagePercent === null ? (
                            <span title={SMALL_GROUP_MESSAGE}>Hidden</span>
                          ) : (
                            `${question.averagePercent}%`
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {!released && (
                <div className="mt-4 flex justify-end">
                  <SubmitButton variant="outline">Save mapping</SubmitButton>
                </div>
              )}
              {assessment.questions.some((q) => q.scoreCount > 0 && q.averagePercent === null) && (
                <p className="mt-3 text-xs text-muted-foreground">{SMALL_GROUP_MESSAGE}</p>
              )}
            </form>
          )}
        </Card>
      </div>
    </>
  );
}
