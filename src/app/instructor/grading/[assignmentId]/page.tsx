import type { Metadata } from "next";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { AnswerText } from "@/components/shared/answer-text";
import { TextArea, TextInput } from "@/components/shared/form";
import {
  Callout,
  Inline,
  Panel,
  RowText,
  Stack,
  Subheading,
  Text,
  WeightRow,
} from "@/components/shared/layout";
import { SubmitButton } from "@/components/shared/submit-button";
import {
  Card,
  EmptyState,
  Field,
  Flash,
  LinkButton,
  PageHeader,
  Pill,
  RowLink,
  param,
  type PillTone,
} from "@/components/shared/ui";
import { AI_LABEL } from "@/lib/ai";
import { QUESTION_TYPE_LABEL } from "@/lib/assignments";
import { requireRole } from "@/lib/authz";
import { dateTime } from "@/lib/dates";
import { GRADE_STAGE_LABEL, MAX_GRADE_COMMENT, type GradeStage } from "@/lib/grading";
import { getGradingView, type GradingView } from "@/server/grading";
import { Book } from "@/components/shared/book";
import {
  approveCorrectionAction,
  autosaveCorrectionAction,
  draftGradesAction,
  reopenCorrectionAction,
  saveCorrectionAction,
  summarizeAnswerAction,
} from "../actions";

export const metadata: Metadata = { title: "Review draft correction · Schola" };

const STAGE_TONE: Record<Exclude<GradeStage, "NONE">, PillTone> = {
  DRAFT: "amber",
  APPROVED: "green",
  RELEASED: "blue",
};
const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? "" : "s"}`;

type Selected = NonNullable<GradingView["selected"]>;

// WF-15 · Submission grading and review (FR-049 – FR-053 · NFR-08, NFR-13).
export default async function GradingReviewPage({
  params,
  searchParams,
}: {
  params: Promise<{ assignmentId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { assignmentId } = await params;
  const user = await requireRole("INSTRUCTOR");
  const query = await searchParams;
  // The submissions of a course the instructor does not teach do not exist for them.
  const view = await getGradingView(user.id, assignmentId, param(query.s));
  if (!view) notFound();
  const { assignment, counts, selected } = view;

  const assignmentFields = (
    <>
      <input type="hidden" name="courseId" value={assignment.courseId} />
      <input type="hidden" name="assignmentId" value={assignment.id} />
    </>
  );
  const submissionFields = (submissionId: string) => (
    <>
      {assignmentFields}
      <input type="hidden" name="submissionId" value={submissionId} />
    </>
  );

  return (
    <>
      <PageHeader
        title="Review draft correction"
        subtitle={`Evidence-backed grading, instructor-controlled · ${assignment.title} · ${assignment.courseCode} · ${assignment.sectionName}`}
        back={{ href: "/instructor/grading", label: "Grade review" }}
      />
      <Flash notice={param(query.notice)} error={param(query.error)} />

      <Stack>
        {view.blocked ? (
          <Callout tone="warning">
            <p>{view.blocked}</p>
            {assignment.rubric.length === 0 && (
              <LinkButton
                href={`/instructor/assignments/${assignment.id}/criteria`}
                variant="outline"
              >
                Define grading criteria
              </LinkButton>
            )}
          </Callout>
        ) : (
          counts.uncorrected > 0 && (
            <Callout>
              <p>
                {plural(counts.uncorrected, "submission")} of {counts.submitted}{" "}
                {counts.uncorrected === 1 ? "has" : "have"} no draft correction yet.
              </p>
              <form action={draftGradesAction}>
                {assignmentFields}
                <SubmitButton pendingLabel="Drafting…">Draft corrections</SubmitButton>
              </form>
            </Callout>
          )
        )}
        {view.rubricChanged && (
          <Callout tone="warning">
            <p>
              The rubric was approved again after {plural(counts.drafts, "draft")} had been made.
              Approved corrections stay as they are.
            </p>
            <form action={draftGradesAction}>
              {assignmentFields}
              <input type="hidden" name="redraft" value="1" />
              <SubmitButton variant="outline" pendingLabel="Drafting…">
                Redraft the unapproved corrections
              </SubmitButton>
            </form>
          </Callout>
        )}

        {/* One submission per page: read through them like a book. Edited
            scores and comments are saved as a draft on every page turn. */}
        <Card title="Student response with highlighted evidence">
          {view.pages.length === 0 ? (
            <EmptyState title="No submissions">No student submitted this assignment.</EmptyState>
          ) : (
            <Book
              cover={{
                eyebrow: `${assignment.courseCode} · ${assignment.sectionName}`,
                title: assignment.title,
                details: [
                  { label: "Submitted", value: String(counts.submitted) },
                  { label: "To review", value: String(counts.drafts) },
                  { label: "Approved", value: String(counts.approved) },
                ],
                note: "One submission per page. Your edits are saved as a draft when you turn the page.",
              }}
              initialPage={selected?.position ?? 0}
              autosave={autosaveCorrectionAction}
              end={{
                title: "End of the submissions",
                note: (
                  <Text tone="muted">
                    Approved corrections are released from the release screen.
                  </Text>
                ),
              }}
              pages={view.pages.map((page) => ({
                id: page.id,
                label: page.studentName,
                unfinished: page.status !== "APPROVED",
                meta: (
                  <Inline>
                    <Pill tone="neutral">
                      Submission {page.position} of {counts.submitted}
                    </Pill>
                    {page.stage !== "NONE" && (
                      <Pill tone={STAGE_TONE[page.stage]}>{GRADE_STAGE_LABEL[page.stage]}</Pill>
                    )}
                  </Inline>
                ),
                content: (
                  <SubmissionPage
                    page={page}
                    maxPoints={assignment.maxPoints}
                    fields={submissionFields(page.id)}
                    blocked={view.blocked}
                  />
                ),
              }))}
            />
          )}
        </Card>

        <Card title="Submissions">
              <Stack>
                <Text tone="muted" size="xs">
                  {counts.approved} of {counts.submitted} approved · {counts.drafts} to review
                  {counts.uncorrected > 0 ? ` · ${counts.uncorrected} not drafted` : ""}
                  {view.release.released > 0 ? ` · ${view.release.released} released` : ""}
                </Text>
                <Stack gap="sm" as="ul">
                  {view.submissions.map((submission) => (
                    <li key={submission.id}>
                      <RowLink
                        href={`/instructor/grading/${assignment.id}?s=${submission.id}`}
                        active={submission.id === selected?.id}
                      >
                        <RowText
                          title={submission.studentName}
                          detail={
                            submission.aiScore === null
                              ? "no draft yet"
                              : `AI ${submission.aiScore} · final ${submission.finalScore} / ${assignment.maxPoints}`
                          }
                        />
                        {submission.stage !== "NONE" && (
                          <Pill tone={STAGE_TONE[submission.stage]}>
                            {GRADE_STAGE_LABEL[submission.stage]}
                          </Pill>
                        )}
                      </RowLink>
                    </li>
                  ))}
                </Stack>
                {/* FR-055: approved corrections are released on their own screen (WF-16). */}
                {counts.approved > 0 && (
                  <LinkButton
                    href={`/instructor/grading/${assignment.id}/release`}
                    variant={view.release.ready > 0 ? "default" : "outline"}
                  >
                    {view.release.ready > 0
                      ? `Release grades (${view.release.ready} ready)`
                      : "Release grades"}
                  </LinkButton>
                )}
                {/* FR-063, FR-064: the individual feedback has its own queue (WF-19). */}
                {view.feedback.total > 0 && (
                  <LinkButton href={`/instructor/grading/${assignment.id}/feedback`} variant="outline">
                    {view.feedback.drafts > 0
                      ? `Review individual feedback (${view.feedback.drafts} to review)`
                      : "Review individual feedback"}
                  </LinkButton>
                )}
                {assignment.rubric.length > 0 && (
                  <>
                    <Subheading divider>Approved rubric</Subheading>
                    <Stack gap="sm">
                      {assignment.rubric.map((criterion) => (
                        <WeightRow
                          key={criterion.name}
                          label={criterion.name}
                          weight={criterion.weight}
                        />
                      ))}
                    </Stack>
                  </>
                )}
              </Stack>
            </Card>
      </Stack>
    </>
  );
}

/** One page of the review book: the student's answers with the evidence, then the review. */
function SubmissionPage({
  page,
  maxPoints,
  fields,
  blocked,
}: {
  page: Selected;
  maxPoints: number;
  fields: ReactNode;
  blocked: string | null;
}) {
  return (
    <Stack>
      <Text tone="muted">
        {page.studentEmail} · submitted {dateTime(page.submittedAt)}
      </Text>
      {page.items.map((item) => (
        <Panel
          key={item.questionId}
          title={`Question ${item.number}`}
          action={
            <Inline>
              <Pill tone="neutral">{QUESTION_TYPE_LABEL[item.type]}</Pill>
              <Pill>{plural(item.maxPoints, "point")}</Pill>
            </Inline>
          }
        >
          <Stack gap="sm">
            <Text preserve strong>
              {item.prompt}
            </Text>
            {/* FR-050: the answer, with the passage the draft rests on highlighted. */}
            <AnswerText text={item.answer} excerpt={item.correction?.excerpt} code={item.type === "CODE"} />
            {item.correction && <Text tone="muted">AI rationale: {item.correction.rationale}</Text>}
            {item.correction?.summary ? (
              <Callout>Summary: {item.correction.summary}</Callout>
            ) : (
              item.correction &&
              item.answer !== "" && (
                <form action={summarizeAnswerAction}>
                  {fields}
                  <input type="hidden" name="questionId" value={item.questionId} />
                  <SubmitButton variant="outline" pendingLabel="Summarizing…">
                    Summarize this answer
                  </SubmitButton>
                </form>
              )
            )}
          </Stack>
        </Panel>
      ))}

      <Subheading divider>Instructor review and approval</Subheading>
      {page.status === null ? (
        <EmptyState title="No draft correction yet">
          {blocked ?? "Use “Draft corrections” above."}
        </EmptyState>
      ) : (
        <ReviewForm selected={page} maxPoints={maxPoints} fields={fields} />
      )}
    </Stack>
  );
}

/** FR-052, FR-053: the AI's proposal beside the instructor's final score and comment. */
function ReviewForm({
  selected,
  maxPoints,
  fields,
}: {
  selected: Selected;
  maxPoints: number;
  fields: ReactNode;
}) {
  const approved = selected.status === "APPROVED";
  return (
    <Stack>
      <Inline>
        <Pill>
          AI score • {selected.aiScore} / {maxPoints}
        </Pill>
        <Pill tone="neutral">{AI_LABEL}</Pill>
      </Inline>
      <Text strong>
        Final score • {selected.finalScore} / {maxPoints}
      </Text>

      {/* Keyed on the submission and its state, so the fields show what is stored.
          data-autosave: the review book saves a draft's edits when the page is turned. */}
      <form
        action={saveCorrectionAction}
        key={`${selected.id}-${selected.status}`}
        data-autosave={approved ? undefined : ""}
      >
        {fields}
        <Stack>
          {selected.items.map((item) => {
            const correction = item.correction;
            if (!correction) return null;
            return (
              <Panel key={item.questionId} title={`Question ${item.number}`}>
                <Stack gap="sm">
                  <input type="hidden" name="questionId" value={item.questionId} />
                  <Field
                    label={`Final score (of ${item.maxPoints})`}
                    htmlFor={`points-${selected.id}-${item.questionId}`}
                    hint={`AI proposed ${correction.aiPoints}.`}
                  >
                    <TextInput
                      id={`points-${selected.id}-${item.questionId}`}
                      name={`points-${item.questionId}`}
                      type="number"
                      min={0}
                      max={item.maxPoints}
                      step={0.25}
                      required
                      disabled={approved}
                      defaultValue={correction.finalPoints ?? correction.aiPoints}
                    />
                  </Field>
                  <Field label="Grading comment" htmlFor={`comment-${selected.id}-${item.questionId}`}>
                    <TextArea
                      id={`comment-${selected.id}-${item.questionId}`}
                      name={`comment-${item.questionId}`}
                      rows={4}
                      maxLength={MAX_GRADE_COMMENT}
                      disabled={approved}
                      defaultValue={correction.finalComment ?? correction.aiComment}
                    />
                  </Field>
                </Stack>
              </Panel>
            );
          })}
          <Text tone="muted" size="xs">
            AI score is stored separately. Your approved grade is final.
          </Text>
          {!approved && (
            <Inline justify="between">
              <SubmitButton
                variant="outline"
                formAction={saveCorrectionAction}
                pendingLabel="Saving…"
              >
                Save changes
              </SubmitButton>
              <SubmitButton formAction={approveCorrectionAction} pendingLabel="Approving…">
                Approve correction
              </SubmitButton>
            </Inline>
          )}
        </Stack>
      </form>

      {approved && (
        <>
          <Text tone="muted">
            Approved {selected.approvedAt ? dateTime(selected.approvedAt) : ""}
            {selected.approvedBy ? ` by ${selected.approvedBy}` : ""}.{" "}
            {selected.releasedAt
              ? `Released to the student on ${dateTime(selected.releasedAt)}. A released grade is final.`
              : "The student sees it only after the grades are released."}
          </Text>
          {!selected.releasedAt && (
            <form action={reopenCorrectionAction}>
              {fields}
              <SubmitButton variant="outline" pendingLabel="Reopening…">
                Reopen correction
              </SubmitButton>
            </form>
          )}
        </>
      )}
    </Stack>
  );
}
