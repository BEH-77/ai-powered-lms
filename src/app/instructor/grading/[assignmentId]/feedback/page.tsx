import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { AnswerText } from "@/components/shared/answer-text";
import { TextArea } from "@/components/shared/form";
import { Callout, Inline, Panel, RowText, Split, Stack, Subheading, Text } from "@/components/shared/layout";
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
import { requireRole } from "@/lib/authz";
import { dateTime } from "@/lib/dates";
import { MAX_FEEDBACK } from "@/lib/feedback";
import { GRADE_STAGE_LABEL, type GradeStage } from "@/lib/grading";
import { getFeedbackQueue, type FeedbackQueue } from "@/server/feedback";
import { approveFeedbackAction, reopenFeedbackAction, saveFeedbackAction } from "../../actions";

export const metadata: Metadata = { title: "Feedback review queue · Schola" };

const STAGE_TONE: Record<Exclude<GradeStage, "NONE">, PillTone> = {
  DRAFT: "amber",
  APPROVED: "green",
  RELEASED: "blue",
};
const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? "" : "s"}`;

type Selected = NonNullable<FeedbackQueue["selected"]>;

// WF-19 · Instructor feedback review (FR-063, FR-064 · FR-054, NFR-08).
export default async function FeedbackReviewPage({
  params,
  searchParams,
}: {
  params: Promise<{ assignmentId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { assignmentId } = await params;
  const user = await requireRole("INSTRUCTOR");
  const query = await searchParams;
  // The feedback of a course the instructor does not teach does not exist for them.
  const view = await getFeedbackQueue(user.id, assignmentId, {
    category: param(query.category),
    open: param(query.open),
  });
  if (!view) notFound();
  const { assignment, counts, selected } = view;
  const page = `/instructor/grading/${assignment.id}/feedback`;
  const inCategory = (category: string | null, open?: string) => {
    const search = new URLSearchParams();
    if (category) search.set("category", category);
    if (open) search.set("open", open);
    return search.size > 0 ? `${page}?${search}` : page;
  };

  return (
    <>
      <PageHeader
        title="Feedback review queue"
        subtitle={`Verify, edit and release individual responses · ${assignment.title} · ${assignment.courseCode} · ${assignment.sectionName}`}
        back={{ href: `/instructor/grading/${assignment.id}`, label: "Review corrections" }}
      />
      <Flash notice={param(query.notice)} error={param(query.error)} />

      <Split ratio="aside-main">
        <Card title="Feedback review queue">
          <Stack>
            <Stack gap="sm" as="ul">
              <li>
                <RowLink href={page} active={view.category === null}>
                  <RowText
                    title={`${assignment.kind} • ${plural(assignment.submissions, "submission")}`}
                    detail={`${plural(counts.total, "feedback item")} · ${counts.drafts} to review`}
                  />
                </RowLink>
              </li>
              {/* The queue grouped by kind of issue, as in the wireframe. */}
              {view.groups.map((group) => (
                <li key={group.category}>
                  <RowLink
                    href={inCategory(group.category)}
                    active={view.category === group.category}
                  >
                    <RowText
                      title={`${group.category} • ${group.total}`}
                      detail={group.drafts > 0 ? `${group.drafts} to review` : "all reviewed"}
                    />
                  </RowLink>
                </li>
              ))}
            </Stack>

            {view.items.length > 0 && (
              <>
                <Subheading divider>{view.category ?? "All feedback"}</Subheading>
                <Stack gap="sm" as="ul">
                  {view.items.map((item) => (
                    <li key={item.key}>
                      <RowLink
                        href={inCategory(view.category, item.key)}
                        active={item.key === selected?.key}
                      >
                        <RowText
                          title={item.studentName}
                          detail={`Question ${item.questionNumber} · ${item.category}`}
                        />
                        <Pill tone={STAGE_TONE[item.stage]}>{GRADE_STAGE_LABEL[item.stage]}</Pill>
                      </RowLink>
                    </li>
                  ))}
                </Stack>
              </>
            )}

            <Text tone="muted" size="xs">
              {counts.approved} approved · {counts.released} released · {counts.drafts} to review.
              Approved feedback reaches a student when the grades are released.
            </Text>
            {counts.approved > 0 && (
              <LinkButton href={`/instructor/grading/${assignment.id}/release`} variant="outline">
                Release grades and feedback
              </LinkButton>
            )}
          </Stack>
        </Card>

        <Card
          title={`${!selected || selected.stage === "DRAFT" ? "Draft feedback" : "Feedback"} with ${
            selected?.questionType === "CODE" ? "code" : "answer"
          } evidence`}
          action={
            selected && (
              <Pill>
                Feedback {selected.position} of {view.items.length}
              </Pill>
            )
          }
        >
          {!selected ? (
            <EmptyState title="No individual feedback yet">
              Schola drafts feedback together with the corrections, for every answer that lost
              points. Draft the corrections on the review screen first.
            </EmptyState>
          ) : (
            <FeedbackReview
              selected={selected}
              courseId={assignment.courseId}
              assignmentId={assignment.id}
              category={view.category}
            />
          )}
        </Card>
      </Split>
    </>
  );
}

/** FR-063: the passage beside the draft. FR-064: the instructor edits, then approves. */
function FeedbackReview({
  selected,
  courseId,
  assignmentId,
  category,
}: {
  selected: Selected;
  courseId: string;
  assignmentId: string;
  category: string | null;
}) {
  const code = selected.questionType === "CODE";
  const draft = selected.stage === "DRAFT";
  const fields = (
    <>
      <input type="hidden" name="courseId" value={courseId} />
      <input type="hidden" name="assignmentId" value={assignmentId} />
      <input type="hidden" name="submissionId" value={selected.submissionId} />
      <input type="hidden" name="questionId" value={selected.questionId} />
      <input type="hidden" name="category" value={category ?? ""} />
    </>
  );
  return (
    <Stack>
      <Inline justify="between">
        <Text tone="muted">
          <Text as="span" strong>
            {selected.studentName}
          </Text>{" "}
          · Question {selected.questionNumber} · {selected.category}
        </Text>
        <Pill tone={STAGE_TONE[selected.stage]}>{GRADE_STAGE_LABEL[selected.stage]}</Pill>
      </Inline>
      <Text preserve strong>
        {selected.prompt}
      </Text>

      {/* FR-063: the line or passage of the student's own answer the feedback is about. */}
      <Panel title={code ? "Line the feedback is about" : "Passage the feedback is about"} tone="tint">
        <Stack gap="sm">
          <AnswerText text={selected.excerpt} code={code} />
          <Text tone="primary">AI rationale: {selected.rationale}</Text>
        </Stack>
      </Panel>
      <Panel title="In the student's answer">
        <AnswerText text={selected.answer} excerpt={selected.excerpt} code={code} />
      </Panel>

      {/* Keyed on the item and its state, so the field shows what is stored. */}
      <form action={saveFeedbackAction} key={`${selected.key}-${selected.stage}`}>
        {fields}
        <Stack>
          <Field
            label={draft ? "Draft comment for the student" : "Feedback for the student"}
            htmlFor="feedback-text"
            hint={
              draft
                ? `Drafted by ${AI_LABEL}. Edit it until it says what you want the student to read.`
                : undefined
            }
          >
            <TextArea
              id="feedback-text"
              name="text"
              rows={5}
              maxLength={MAX_FEEDBACK}
              required
              disabled={!draft}
              defaultValue={selected.text}
            />
          </Field>
          {selected.edited && <Callout>AI draft, kept unchanged: {selected.aiText}</Callout>}
          {draft && (
            <>
              <Text tone="muted" size="xs">
                The AI draft is stored separately. The student only ever sees the text you
                approve, and only after you release the grades.
              </Text>
              <Inline justify="between">
                <SubmitButton
                  variant="outline"
                  formAction={saveFeedbackAction}
                  pendingLabel="Saving…"
                >
                  Save edited draft
                </SubmitButton>
                <SubmitButton formAction={approveFeedbackAction} pendingLabel="Approving…">
                  Approve feedback
                </SubmitButton>
              </Inline>
            </>
          )}
        </Stack>
      </form>

      {!draft && (
        <>
          <Text tone="muted">
            Approved {selected.approvedAt ? dateTime(selected.approvedAt) : ""}
            {selected.approvedBy ? ` by ${selected.approvedBy}` : ""}.{" "}
            {selected.releasedAt
              ? `Released to the student on ${dateTime(selected.releasedAt)}. Released feedback is final.`
              : selected.gradeStage === "DRAFT"
                ? "It waits for this student's correction: feedback is released together with an approved grade."
                : "The student sees it only after the grades are released."}
          </Text>
          {!selected.releasedAt && (
            <form action={reopenFeedbackAction}>
              {fields}
              <SubmitButton variant="outline" pendingLabel="Reopening…">
                Reopen feedback
              </SubmitButton>
            </form>
          )}
        </>
      )}
    </Stack>
  );
}
