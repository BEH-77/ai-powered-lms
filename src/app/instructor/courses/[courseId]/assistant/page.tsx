import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { CourseTabs } from "@/components/shared/course-tabs";
import { PromptButton, Select, TextInput } from "@/components/shared/form";
import {
  Callout,
  ChatMessage,
  DetailList,
  ExternalLink,
  Inline,
  Panel,
  Split,
  Stack,
  Text,
  TextLink,
  Toolbar,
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
} from "@/components/shared/ui";
import { AI_LABEL } from "@/lib/ai";
import { requireRole } from "@/lib/authz";
import { MAX_COURSE_QUESTION } from "@/lib/coverage";
import { dateTime } from "@/lib/dates";
import { getCourseAssistant, type CourseAssistant } from "@/server/course-assistant";
import { askCourseAction, clearCourseChatAction } from "./actions";

export const metadata: Metadata = { title: "Course teaching assistant · Schola" };

const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? "" : "s"}`;

type Selected = NonNullable<CourseAssistant["selected"]>;

// WF-17 · Resource coverage and course chat (FR-057, FR-058, FR-060 · NFR-08, NFR-11).
export default async function CourseAssistantPage({
  params,
  searchParams,
}: {
  params: Promise<{ courseId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { courseId } = await params;
  const user = await requireRole("INSTRUCTOR");
  const query = await searchParams;
  // A course the instructor does not teach does not exist for them.
  const view = await getCourseAssistant(user.id, courseId, { assignmentId: param(query.assignment) });
  if (!view) notFound();
  const { course, selected, chat } = view;
  const gapsOnly = param(query.show) === "gaps";
  const page = `/instructor/courses/${course.id}/assistant`;

  return (
    <>
      <PageHeader
        title="Course teaching assistant"
        subtitle={`Inspect content gaps using evidence · ${course.code} · ${course.title}`}
        back={{ href: "/instructor/courses", label: "My courses" }}
      />
      <CourseTabs courseId={course.id} current="assistant" />
      <Flash notice={param(query.notice)} error={param(query.error)} />

      <Split ratio="even">
        <Card title="Resource coverage comparison">
          {!selected ? (
            <EmptyState title="No assignments yet">
              Create an assignment and choose its concepts. Schola then compares them with the
              concepts your course resources cover.
            </EmptyState>
          ) : (
            <Stack>
              <form method="get">
                <Toolbar>
                  <Field label="Assignment" htmlFor="assignment">
                    <Select id="assignment" name="assignment" defaultValue={selected.id}>
                      {view.assignments.map((assignment) => (
                        <option key={assignment.id} value={assignment.id}>
                          {assignment.title}
                          {assignment.status === "DRAFT" ? " (draft)" : ""} ·{" "}
                          {assignment.gaps === 0 ? "no gap" : plural(assignment.gaps, "gap")}
                        </option>
                      ))}
                    </Select>
                  </Field>
                  <SubmitButton variant="outline">Compare</SubmitButton>
                </Toolbar>
              </form>
              <Coverage
                selected={selected}
                gapsOnly={gapsOnly}
                page={page}
                materialsHref={`/instructor/courses/${course.id}/materials`}
              />
            </Stack>
          )}
        </Card>

        <Card title="Ask Schola about this course">
          <Stack>
            {chat.messages.length === 0 ? (
              <Text tone="muted">
                Ask about a concept, the weakest concepts, earlier assignments and quizzes, or the
                course resources. Schola answers from this course’s saved statistics and anonymized
                evidence, and never names a student.
              </Text>
            ) : (
              <Stack gap="sm" as="ol">
                {chat.messages.map((message) => (
                  <li key={message.id}>
                    <ChatMessage
                      author={message.author === "SCHOLA" ? "Schola" : "You"}
                      tone={message.author === "SCHOLA" ? "schola" : "person"}
                      meta={dateTime(message.createdAt)}
                    >
                      <Stack gap="sm">
                        {message.headline && <Text strong>{message.headline}</Text>}
                        <Text preserve>{message.text}</Text>
                        {message.linkHref && message.linkLabel && (
                          <TextLink href={message.linkHref}>{message.linkLabel}</TextLink>
                        )}
                      </Stack>
                    </ChatMessage>
                  </li>
                ))}
              </Stack>
            )}

            {chat.messages.length === 0 && (
              <form action={askCourseAction}>
                <input type="hidden" name="courseId" value={course.id} />
                <input type="hidden" name="assignment" value={selected?.id ?? ""} />
                <Stack gap="sm">
                  {chat.prompts.map((prompt) => (
                    <PromptButton key={prompt} name="question" value={prompt}>
                      {prompt}
                    </PromptButton>
                  ))}
                </Stack>
              </form>
            )}

            {/* Keyed on the conversation, so the field is empty again after an answer. */}
            <form action={askCourseAction} key={chat.messages.length}>
              <input type="hidden" name="courseId" value={course.id} />
              <input type="hidden" name="assignment" value={selected?.id ?? ""} />
              <Stack gap="sm">
                <Field
                  label="Your question"
                  htmlFor="course-question"
                  hint={`Answered by ${AI_LABEL} from the saved statistics of ${course.code} only.`}
                >
                  <TextInput
                    id="course-question"
                    name="question"
                    required
                    maxLength={MAX_COURSE_QUESTION}
                    autoComplete="off"
                    placeholder={
                      chat.messages.length > 0
                        ? "Ask a follow-up about earlier assignments…"
                        : "Ask about this course…"
                    }
                  />
                </Field>
                <Inline justify="end">
                  <SubmitButton pendingLabel="Asking…">Ask</SubmitButton>
                </Inline>
              </Stack>
            </form>
            {/* Its own form: Enter in the question field must ask, never clear. */}
            {chat.messages.length > 0 && (
              <form action={clearCourseChatAction}>
                <input type="hidden" name="courseId" value={course.id} />
                <input type="hidden" name="assignment" value={selected?.id ?? ""} />
                <SubmitButton variant="outline" pendingLabel="Clearing…">
                  Clear conversation
                </SubmitButton>
              </form>
            )}
          </Stack>
        </Card>
      </Split>
    </>
  );
}

/** FR-057: the concepts of one assignment beside the resources that cover them. FR-058: what to add. */
function Coverage({
  selected,
  gapsOnly,
  page,
  materialsHref,
}: {
  selected: Selected;
  gapsOnly: boolean;
  page: string;
  materialsHref: string;
}) {
  const { summary } = selected;
  const rows = gapsOnly ? selected.rows.filter((row) => row.gap !== null) : selected.rows;
  const here = `${page}?assignment=${selected.id}`;
  if (summary.concepts === 0) {
    return (
      <EmptyState title="No concepts chosen for this assignment">
        Choose the concepts it covers on the assignment page; they are compared with your course
        resources here.
      </EmptyState>
    );
  }
  return (
    <Stack>
      {summary.uncovered.length > 0 ? (
        <Callout tone="warning">
          Not covered by any course resource: {summary.uncovered.join(", ")}.
        </Callout>
      ) : (
        <Callout tone={summary.gaps > 0 ? "info" : "ok"}>
          {summary.covered} of {plural(summary.concepts, "concept")} of this assignment{" "}
          {summary.covered === 1 ? "is" : "are"} covered by a course resource
          {summary.gaps > 0
            ? `; ${summary.gaps} ${summary.gaps === 1 ? "has" : "have"} a gap.`
            : ". No gap was found."}
        </Callout>
      )}

      {rows.map((row) => (
        <Panel
          key={row.conceptId}
          title={row.conceptName}
          action={<Pill tone={row.gap ? "amber" : "green"}>{row.gap ? "Gap" : "Covered"}</Pill>}
        >
          <Stack gap="sm">
            <DetailList
              items={[
                { label: "Assignment topic", value: row.conceptName },
                {
                  label: "Covered source",
                  value:
                    row.sources.length === 0 ? (
                      "None"
                    ) : (
                      <Stack gap="sm" as="ul">
                        {row.sources.map((source) => (
                          <li key={source.key}>
                            <ExternalLink href={source.href}>{source.label}</ExternalLink>
                            {!source.linked && (
                              <Text as="span" tone="muted" size="xs">
                                {" "}
                                · not linked to this assignment
                              </Text>
                            )}
                          </li>
                        ))}
                      </Stack>
                    ),
                },
                { label: "Gap identified", value: row.gapLabel ?? "None found" },
                { label: "Suggested improvement", value: row.suggestion ?? "Nothing to add" },
              ]}
            />
            {row.evidence && (
              <Text tone="muted" size="xs">
                Evidence: {row.evidence}
              </Text>
            )}
          </Stack>
        </Panel>
      ))}
      {gapsOnly && rows.length === 0 && (
        <Text tone="muted">No improvement is suggested for this assignment.</Text>
      )}

      {gapsOnly ? (
        <Inline justify="between">
          <LinkButton href={here} variant="outline">
            Show all concepts
          </LinkButton>
          {rows.length > 0 && <LinkButton href={materialsHref}>Add a course resource</LinkButton>}
        </Inline>
      ) : (
        summary.gaps > 0 && (
          <LinkButton href={`${here}&show=gaps`} variant="outline">
            Review suggested improvements
          </LinkButton>
        )
      )}
    </Stack>
  );
}
