import type { Metadata } from "next";
import { SubmitButton } from "@/components/shared/submit-button";
import {
  BUTTON_SIZE,
  Card,
  EmphasisStar,
  EmptyState,
  Field,
  Flash,
  LinkButton,
  Meter,
  PageHeader,
  Pill,
  Row,
  inputClass,
  param,
  type PillTone,
} from "@/components/shared/ui";
import { buttonVariants } from "@/components/ui/button";
import { AI_LABEL } from "@/lib/ai";
import { requireRole } from "@/lib/authz";
import { shortDate } from "@/lib/dates";
import { SMALL_GROUP_MESSAGE } from "@/lib/privacy";
import { cn } from "@/lib/utils";
import {
  MAX_NOTE_LENGTH,
  getClassOverview,
  insightFilters,
  listInsights,
  type InsightView,
} from "@/server/insights";
import { getInstructorCourses } from "@/server/instructor-courses";
import { annotateInsightAction, generateInsightsAction, reviewInsightAction } from "./actions";

export const metadata: Metadata = { title: "Class insights · Schola" };

const QUESTIONS_SHOWN = 8;
/** Marks an assignment in the "Based on" filter, next to the assessment ids. */
const ASSIGNMENT_PREFIX = "assignment:";

const STATUS: Record<InsightView["status"], { label: string; tone: PillTone }> = {
  PROPOSED: { label: "Proposed", tone: "blue" },
  ACCEPTED: { label: "Accepted", tone: "green" },
  DISMISSED: { label: "Dismissed", tone: "neutral" },
};

// WF-11 · Class insights
// (FR-034 – FR-038, FR-042, FR-056, FR-061 · NFR-11, NFR-16).
export default async function InsightsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await requireRole("INSTRUCTOR");
  const query = await searchParams;
  const courses = await getInstructorCourses(user.id);
  // Only the instructor's own courses can be chosen (NFR-08).
  const course = courses.find((c) => c.id === param(query.course)) ?? courses[0];

  if (!course) {
    return (
      <>
        <PageHeader
          title="Class performance insights"
          subtitle="Find recurring gaps and verify the evidence"
        />
        <Card>
          <EmptyState title="No courses yet">Create a course to see class insights.</EmptyState>
        </Card>
      </>
    );
  }

  // "Based on" carries an assessment id, or "assignment:<id>" for an assignment (FR-056).
  const basedOn = param(query.assessment) ?? "";
  const scope = {
    sectionId: param(query.section),
    ...(basedOn.startsWith(ASSIGNMENT_PREFIX)
      ? { assignmentId: basedOn.slice(ASSIGNMENT_PREFIX.length) }
      : { assessmentId: basedOn || undefined }),
  };
  const [filters, overview, insights] = await Promise.all([
    insightFilters(course.id),
    getClassOverview(course.id, scope),
    listInsights(course.id),
  ]);
  const assessmentId = overview.basis === "ASSESSMENT" ? basedOn : "";
  const work = overview.work ?? "assessment";
  const sectionId = filters.sections.some((s) => s.id === scope.sectionId)
    ? (scope.sectionId ?? "")
    : "";
  const hiddenFields = (
    <>
      <input type="hidden" name="courseId" value={course.id} />
      <input type="hidden" name="section" value={sectionId} />
      <input type="hidden" name="assessment" value={assessmentId} />
    </>
  );
  const questions = overview.questions.slice(0, QUESTIONS_SHOWN);

  return (
    <>
      <PageHeader
        title="Class performance insights"
        subtitle="Find recurring gaps and verify the evidence"
        actions={
          <a
            href={`/instructor/insights/export?course=${course.id}`}
            download
            className={cn(buttonVariants({ variant: "outline" }), BUTTON_SIZE, "bg-card text-primary")}
          >
            Export CSV
            <span className="sr-only"> of the concept and question statistics of this course</span>
          </a>
        }
      />
      <Flash notice={param(query.notice)} error={param(query.error)} />

      {/* FR-034: filter by course, section and assessment. */}
      <form
        method="get"
        className="mb-5 flex flex-wrap items-end gap-3 rounded-2xl border glass-shell px-5 py-4 text-sidebar-foreground shadow-card"
      >
        <Field label="Course" htmlFor="course" className="min-w-52">
          <select id="course" name="course" defaultValue={course.id} className={inputClass}>
            {courses.map((c) => (
              <option key={c.id} value={c.id}>
                {c.code} · {c.title}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Section" htmlFor="section" className="min-w-40">
          <select id="section" name="section" defaultValue={sectionId} className={inputClass}>
            <option value="">All sections</option>
            {filters.sections.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name} ({s.size} student{s.size === 1 ? "" : "s"})
              </option>
            ))}
          </select>
        </Field>
        <Field label="Based on" htmlFor="assessment" className="min-w-52">
          <select id="assessment" name="assessment" defaultValue={assessmentId} className={inputClass}>
            <option value="">Current mastery</option>
            {filters.assessments.map((a) => (
              <option key={a.id} value={a.id}>
                {a.title} · {a.sectionName} · {shortDate(a.scheduledAt)}
              </option>
            ))}
            {filters.assignments.map((a) => (
              <option key={a.id} value={`${ASSIGNMENT_PREFIX}${a.id}`}>
                {a.title} · {a.sectionName} · assignment, approved grades
              </option>
            ))}
          </select>
        </Field>
        <button type="submit" className={cn(buttonVariants({ variant: "default" }), BUTTON_SIZE)}>
          Apply
        </button>
      </form>

      <div className="grid items-start gap-4 lg:grid-cols-2">
        <Card
          title={
            overview.basis === "ASSESSMENT"
              ? `% of students weak in this ${work}`
              : "% of section rated weak"
          }
        >
          <p className="-mt-2 mb-4 text-sm text-muted-foreground">
            {overview.scopeLabel} · {overview.groupSize} student
            {overview.groupSize === 1 ? "" : "s"}
            {overview.basis === "ASSESSMENT"
              ? ` · weak = under 60% of a concept’s points${
                  overview.work === "assignment" ? " · approved grades only" : ""
                }`
              : " · by current mastery"}
          </p>
          {overview.hidden ? (
            <EmptyState title="Statistics hidden">{SMALL_GROUP_MESSAGE}</EmptyState>
          ) : overview.weak.length === 0 ? (
            <EmptyState title="Nothing to show yet">
              {overview.basis === "ASSESSMENT"
                ? overview.work === "assignment"
                  ? "No question of this assignment names the concept it tests, or no correction is approved yet."
                  : "Map this assessment’s questions to concepts to see results by concept."
                : "Publish the concept list of this course first."}
            </EmptyState>
          ) : (
            <ul>
              {overview.weak.map((row) => (
                <li key={row.conceptId} className="border-b py-3.5 first:pt-0 last:border-b-0 last:pb-0">
                  <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_4.5rem] items-center gap-4 text-sm">
                    <span className="flex items-center gap-1.5 font-semibold">
                      {row.emphasized && <EmphasisStar />}
                      {row.conceptName}
                    </span>
                    <Meter
                      value={row.percentWeak}
                      label={`Share of students weak on ${row.conceptName}`}
                    />
                    <span className="num text-right font-heading text-2xl leading-none">
                      {row.percentWeak === null ? (
                        <span title={SMALL_GROUP_MESSAGE} className="font-sans text-sm text-muted-foreground">
                          Hidden
                        </span>
                      ) : (
                        `${row.percentWeak}%`
                      )}
                    </span>
                  </div>
                  <p className="num mt-1 text-xs text-muted-foreground">
                    {row.percentWeak === null
                      ? `${row.students} student${row.students === 1 ? "" : "s"} with a result`
                      : `${row.weak} of ${row.students} students`}
                    {/* FR-056: where marks were lost in this assessment or assignment. */}
                    {row.percentLost !== null && ` · ${row.percentLost}% of the points lost on average`}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card title="Question evidence">
          <p className="-mt-2 mb-4 text-sm text-muted-foreground">
            {overview.basis === "ASSESSMENT"
              ? "Average share of the points earned per question"
              : "Practice and understanding-check questions, hardest first"}
          </p>
          {overview.hidden ? (
            <EmptyState title="Statistics hidden">{SMALL_GROUP_MESSAGE}</EmptyState>
          ) : questions.length === 0 ? (
            <EmptyState title="No answers yet">
              Question statistics appear once students have answered.
            </EmptyState>
          ) : (
            <>
              <ul>
                {questions.map((q) => (
                  <li key={q.id}>
                    <Row className="items-start">
                      <span aria-hidden className="num w-16 shrink-0 font-heading text-2xl leading-none">
                        {q.percentCorrect === null ? "–" : `${q.percentCorrect}%`}
                      </span>
                      <div className="min-w-0 flex-1">
                        <p>
                          <span className="font-semibold">
                            {q.percentCorrect === null ? "Hidden" : `${q.percentCorrect}% correct`}
                          </span>
                          <span className="text-muted-foreground"> • {q.conceptName}</span>
                          {q.format && (
                            <span className="text-muted-foreground">
                              {" "}
                              • {q.format}, difficulty {q.difficulty}/3
                            </span>
                          )}
                        </p>
                        <p className="mt-0.5">{q.label}</p>
                        <p className="num mt-0.5 text-xs text-muted-foreground">
                          {q.students} student{q.students === 1 ? "" : "s"}
                          {q.meanAttempts !== null && ` · ${q.meanAttempts} attempts per student`}
                          {q.percentCorrect === null && ` · ${SMALL_GROUP_MESSAGE}`}
                        </p>
                        {q.commonIncorrect.length > 0 && (
                          <details className="mt-1.5">
                            <summary className="cursor-pointer font-semibold text-primary">
                              Common incorrect answers
                            </summary>
                            <ul className="mt-1.5 space-y-1.5">
                              {q.commonIncorrect.map((wrong, index) => (
                                <li key={index}>
                                  <span className="text-muted-foreground">
                                    {wrong.students} student{wrong.students === 1 ? "" : "s"}:
                                  </span>{" "}
                                  “{wrong.text}”
                                </li>
                              ))}
                            </ul>
                          </details>
                        )}
                      </div>
                    </Row>
                  </li>
                ))}
              </ul>
              {overview.questions.length > questions.length && (
                <p className="mt-3 text-xs text-muted-foreground">
                  Showing {questions.length} of {overview.questions.length} questions. The CSV
                  export has all of them.
                </p>
              )}
            </>
          )}
        </Card>
      </div>

      <section aria-labelledby="gaps-heading" className="mt-6">
        <div className="mb-3 flex flex-wrap items-end justify-between gap-3 rounded-2xl border glass-shell px-5 py-4 text-sidebar-foreground shadow-card">
          <div>
            <h2 id="gaps-heading" className="text-section">
              Recurring gaps
            </h2>
            <p className="text-sm text-sidebar-muted">
              Proposed from the answers of all sections of {course.title}. {AI_LABEL}: nothing
              here is used until you accept it.
            </p>
          </div>
          <form action={generateInsightsAction}>
            {hiddenFields}
            <SubmitButton variant="outline" pendingLabel="Looking…">
              Find recurring gaps
            </SubmitButton>
          </form>
        </div>

        {insights.length === 0 ? (
          <Card>
            <EmptyState title="No insights yet">
              Choose “Find recurring gaps” to look for misconceptions in your students’ answers.
            </EmptyState>
          </Card>
        ) : (
          <ul className="space-y-4">
            {insights.map((insight) => (
              <li key={insight.id}>
                <Card>
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <h3 className="flex items-baseline gap-3 font-heading text-xl leading-snug">
                      <span aria-hidden className="numeral text-[1.75rem] text-primary">
                        {insight.affected}/{insight.answered}
                      </span>
                      {insight.title}
                    </h3>
                    <Pill tone={STATUS[insight.status].tone}>{STATUS[insight.status].label}</Pill>
                  </div>
                  <p className="num mt-2 text-sm">
                    {insight.affected} of {insight.answered} students affected
                    {insight.detail && ` • ${insight.detail}`}
                    {" • "}Evidence: {insight.evidence.length} anonymized excerpt
                    {insight.evidence.length === 1 ? "" : "s"} available.
                  </p>
                  {insight.reviewedBy && (
                    <p className="mt-1 text-xs text-muted-foreground">
                      {STATUS[insight.status].label} by {insight.reviewedBy}
                    </p>
                  )}

                  {/* FR-038 / NFR-16: the evidence is one action away. */}
                  <details className="mt-3 text-sm">
                    <summary className="inline-flex cursor-pointer rounded-full border border-primary/20 bg-primary/10 px-3 py-1 font-semibold text-primary">
                      Review evidence
                    </summary>
                    <ul className="mt-3 space-y-3">
                      {insight.evidence.map((item, index) => (
                        <li key={index} className="rounded-lg border px-4 py-3">
                          <p className="text-xs text-muted-foreground">
                            Student response {index + 1}, to the question:{" "}
                            <span className="text-foreground">
                              {item.questionPrompt ?? "(question no longer available)"}
                            </span>
                          </p>
                          <blockquote className="mt-1.5 border-l-2 border-primary/40 pl-3">
                            “{item.excerpt}”
                          </blockquote>
                        </li>
                      ))}
                    </ul>
                    <p className="mt-2 text-xs text-muted-foreground">
                      Excerpts are shown without names. Concept: {insight.conceptName}.
                    </p>
                  </details>

                  {/* FR-061: the same gap across successive assessments. */}
                  {insight.status === "ACCEPTED" && insight.trend.length > 0 && (
                    <div className="mt-4 text-sm">
                      <h4 className="font-semibold">Across assessments</h4>
                      <ol className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1.5">
                        {insight.trend.map((point, index) => (
                          <li key={point.assessmentId} className="flex items-center gap-2">
                            {index > 0 && <span aria-hidden>→</span>}
                            <span className="rounded-lg border bg-muted/50 px-2.5 py-1">
                              {point.title} · {shortDate(point.at)}:{" "}
                              <span className="font-semibold">
                                {point.percentWeak === null
                                  ? "hidden"
                                  : `${point.percentWeak}% weak`}
                              </span>
                            </span>
                          </li>
                        ))}
                      </ol>
                      <p className="mt-1 text-xs text-muted-foreground">
                        Share of students who earned under 60% of the points for{" "}
                        {insight.conceptName} in each assessment.
                      </p>
                    </div>
                  )}

                  <form action={annotateInsightAction} className="mt-4">
                    {hiddenFields}
                    <input type="hidden" name="insightId" value={insight.id} />
                    <label htmlFor={`note-${insight.id}`} className="block text-sm font-semibold">
                      Your note
                    </label>
                    <textarea
                      id={`note-${insight.id}`}
                      name="note"
                      rows={2}
                      maxLength={MAX_NOTE_LENGTH}
                      defaultValue={insight.note}
                      placeholder="For example: revisit in Tuesday’s lecture with a counting exercise."
                      className={cn(inputClass, "mt-1.5")}
                    />
                    <div className="mt-2">
                      <SubmitButton variant="outline">Save note</SubmitButton>
                    </div>
                  </form>

                  <form action={reviewInsightAction} className="mt-4 flex flex-wrap gap-2 border-t pt-4">
                    {hiddenFields}
                    <input type="hidden" name="insightId" value={insight.id} />
                    {insight.status === "PROPOSED" ? (
                      <>
                        <SubmitButton name="decision" value="ACCEPTED" className="min-w-36">
                          Accept insight
                        </SubmitButton>
                        <SubmitButton name="decision" value="DISMISSED" variant="outline">
                          Dismiss
                        </SubmitButton>
                      </>
                    ) : (
                      <SubmitButton name="decision" value="PROPOSED" variant="outline">
                        Reopen as proposal
                      </SubmitButton>
                    )}
                    {/* FR-041: practice on this concept for a section or a student. */}
                    <LinkButton
                      href={`/instructor/students?course=${course.id}&concept=${insight.conceptId}#assign`}
                      variant={insight.status === "ACCEPTED" ? "default" : "outline"}
                      className="ml-auto"
                    >
                      Assign practice
                      <span className="sr-only"> on {insight.conceptName}</span>
                    </LinkButton>
                  </form>
                </Card>
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}
