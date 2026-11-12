import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { CheckItem, TextArea, TextInput } from "@/components/shared/form";
import {
  Callout,
  ChatMessage,
  Columns,
  Panel,
  Split,
  Stack,
  Subheading,
  Text,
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
  param,
  type PillTone,
} from "@/components/shared/ui";
import { AI_LABEL } from "@/lib/ai";
import { requireRole } from "@/lib/authz";
import {
  MAX_CRITERIA,
  MAX_CRITERIA_MESSAGE,
  MAX_CRITERION_DESCRIPTION,
  MAX_CRITERION_NAME,
  type RubricState,
} from "@/lib/criteria";
import { dateTime } from "@/lib/dates";
import { getCriteria } from "@/server/criteria";
import {
  continueCriteriaAction,
  saveRubricAction,
  sendCriteriaMessageAction,
  startCriteriaAction,
} from "./actions";

export const metadata: Metadata = { title: "Grading criteria · Schola" };

const STATE: Record<RubricState, { label: string; tone: PillTone }> = {
  NONE: { label: "Not approved yet", tone: "neutral" },
  APPROVED: { label: "Approved", tone: "green" },
  OUTDATED: { label: "Approved · conversation continued", tone: "amber" },
};

// WF-14 · AI grading criteria chat (FR-045, FR-046, FR-047 · NFR-08, NFR-13).
export default async function CriteriaPage({
  params,
  searchParams,
}: {
  params: Promise<{ assignmentId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { assignmentId } = await params;
  const user = await requireRole("INSTRUCTOR");
  const query = await searchParams;
  // The criteria of a course the instructor does not teach do not exist for them.
  const view = await getCriteria(user.id, assignmentId);
  if (!view) notFound();

  const page = `/instructor/assignments/${view.assignment.id}/criteria`;
  // The form shows the approved rubric, or Schola's proposal while none is
  // approved or when the instructor asks for the updated proposal.
  const showProposal = view.state === "NONE" || param(query.use) === "proposal";
  const criteria = showProposal ? view.proposal.criteria : view.rubric;
  const required = new Set(
    showProposal
      ? view.proposal.requiredConceptIds
      : view.concepts.filter((c) => c.required).map((c) => c.id)
  );
  const rows = Math.min(MAX_CRITERIA, criteria.length + 1);

  const hiddenFields = (
    <>
      <input type="hidden" name="courseId" value={view.assignment.courseId} />
      <input type="hidden" name="assignmentId" value={view.assignment.id} />
    </>
  );

  return (
    <>
      <PageHeader
        title="Define grading criteria"
        subtitle={`The teacher sets the standard · ${view.assignment.title} · ${view.assignment.courseCode}`}
        back={{ href: `/instructor/assignments/${view.assignment.id}`, label: view.assignment.title }}
      />
      <Flash notice={param(query.notice)} error={param(query.error)} />

      <Split ratio="even">
        <Card title="Grading criteria conversation" action={<Pill tone="neutral">{AI_LABEL}</Pill>}>
          {view.messages.length === 0 ? (
            <Stack>
              <EmptyState title="No conversation yet">
                Schola asks what a correct answer must contain. Your answers are saved and become
                the rubric proposal.
              </EmptyState>
              <form action={startCriteriaAction}>
                {hiddenFields}
                <SubmitButton pendingLabel="Starting…">Start the conversation</SubmitButton>
              </form>
            </Stack>
          ) : (
            <Stack>
              <Stack gap="sm" as="ol">
                {view.messages.map((message) => (
                  <li key={message.id}>
                    <ChatMessage
                      author={message.authorName}
                      tone={message.author === "SCHOLA" ? "schola" : "person"}
                      meta={dateTime(message.createdAt)}
                    >
                      {message.text}
                    </ChatMessage>
                  </li>
                ))}
              </Stack>

              {view.awaitingSchola ? (
                <>
                  <Callout tone="warning">
                    Your last answer is saved. Schola has not replied to it yet.
                  </Callout>
                  <form action={continueCriteriaAction}>
                    {hiddenFields}
                    <SubmitButton pendingLabel="Asking…">Ask Schola to continue</SubmitButton>
                  </form>
                </>
              ) : (
                // Keyed on the number of messages, so the field is empty after each answer.
                <form action={sendCriteriaMessageAction} key={view.messages.length}>
                  {hiddenFields}
                  <Stack gap="sm">
                    <Field label="Your answer" htmlFor="message">
                      <TextArea
                        id="message"
                        name="message"
                        rows={3}
                        required
                        maxLength={MAX_CRITERIA_MESSAGE}
                        placeholder="Answer in your own words. This becomes part of the rubric proposal."
                      />
                    </Field>
                    <SubmitButton pendingLabel="Saving…">Continue criteria chat</SubmitButton>
                  </Stack>
                </form>
              )}
              <Text tone="muted" size="xs">
                Every message is saved the moment you send it and is kept with the assignment for
                later review. Messages cannot be edited or deleted.
              </Text>
            </Stack>
          )}
        </Card>

        <Card
          title="Approved grading rubric"
          action={<Pill tone={STATE[view.state].tone}>{STATE[view.state].label}</Pill>}
        >
          <Stack>
            {view.state === "NONE" && (
              <Callout>
                {view.answers === 0
                  ? "A starting template. Schola fills it from your answers in the conversation."
                  : "Proposed from your answers. Nothing is used for grading until you save it."}
              </Callout>
            )}
            {view.state !== "NONE" && !showProposal && (
              <Text tone="muted">
                Approved {view.approvedAt ? dateTime(view.approvedAt) : ""}
                {view.approvedBy ? ` by ${view.approvedBy}` : ""}.
              </Text>
            )}
            {view.state === "OUTDATED" && !showProposal && (
              <Callout tone="warning">
                <p>You answered Schola after approving this rubric.</p>
                <LinkButton href={`${page}?use=proposal`} variant="outline">
                  Load the updated proposal
                </LinkButton>
              </Callout>
            )}
            {view.state !== "NONE" && showProposal && (
              <Callout>
                <p>This is Schola’s updated proposal. It replaces the approved rubric only when you save it.</p>
                <LinkButton href={page} variant="outline">
                  Back to the approved rubric
                </LinkButton>
              </Callout>
            )}

            <form
              action={saveRubricAction}
              key={showProposal ? `proposal-${view.answers}` : `saved-${view.approvedAt?.getTime()}`}
            >
              {hiddenFields}
              <input type="hidden" name="rows" value={rows} />
              <Stack>
                {Array.from({ length: rows }, (_, index) => {
                  const criterion = criteria[index];
                  return (
                    <Panel
                      key={index}
                      title={criterion ? `Criterion ${index + 1}` : "Add a criterion"}
                      tone={criterion ? "plain" : "dashed"}
                    >
                      <Stack gap="sm">
                        <Columns count="wide-narrow">
                          <Field label="Name" htmlFor={`c-${index}-name`}>
                            <TextInput
                              id={`c-${index}-name`}
                              name={`c-${index}-name`}
                              maxLength={MAX_CRITERION_NAME}
                              defaultValue={criterion?.name ?? ""}
                            />
                          </Field>
                          <Field label="Weight %" htmlFor={`c-${index}-weight`}>
                            <TextInput
                              id={`c-${index}-weight`}
                              name={`c-${index}-weight`}
                              type="number"
                              min={1}
                              max={100}
                              step={1}
                              defaultValue={criterion?.weight ?? ""}
                            />
                          </Field>
                        </Columns>
                        <Field label="What earns the points" htmlFor={`c-${index}-description`}>
                          <TextArea
                            id={`c-${index}-description`}
                            name={`c-${index}-description`}
                            rows={2}
                            maxLength={MAX_CRITERION_DESCRIPTION}
                            defaultValue={criterion?.description ?? ""}
                          />
                        </Field>
                      </Stack>
                    </Panel>
                  );
                })}
                <Text tone="muted" size="xs">
                  Clear a name to remove that criterion. The weights must add up to 100%.
                </Text>

                <Subheading divider>Required concepts</Subheading>
                {view.concepts.length === 0 ? (
                  <Text tone="muted">
                    No concepts are associated with this assignment yet. Tick them on the
                    assignment page first.
                  </Text>
                ) : (
                  <Stack gap="sm" as="ul">
                    {view.concepts.map((concept) => (
                      <li key={concept.id}>
                        <CheckItem
                          id={`required-${concept.id}`}
                          name="requiredConceptId"
                          value={concept.id}
                          defaultChecked={required.has(concept.id)}
                          label={concept.name}
                          description="A correct answer must show this concept."
                        />
                      </li>
                    ))}
                  </Stack>
                )}

                <SubmitButton pendingLabel="Saving…">Save approved rubric</SubmitButton>
              </Stack>
            </form>
          </Stack>
        </Card>
      </Split>
    </>
  );
}
