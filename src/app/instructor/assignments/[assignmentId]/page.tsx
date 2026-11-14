import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { CheckItem, Select, TextArea, TextInput } from "@/components/shared/form";
import {
  Callout,
  Columns,
  DetailList,
  ExternalLink,
  Inline,
  Panel,
  Split,
  Stack,
  Subheading,
  Text,
  WeightRow,
} from "@/components/shared/layout";
import { SubmitButton } from "@/components/shared/submit-button";
import {
  Card,
  EmphasisStar,
  EmptyState,
  Field,
  Flash,
  LinkButton,
  PageHeader,
  Pill,
  param,
} from "@/components/shared/ui";
import {
  ASSIGNMENT_STATE_LABEL,
  DEFAULT_POINTS,
  MAX_HINTS,
  MAX_INSTRUCTIONS,
  MAX_POINTS,
  MAX_PROMPT,
  MAX_TITLE,
  QUESTION_TYPES,
  QUESTION_TYPE_LABEL,
  assignmentState,
  publishProblems,
  uncoveredConcepts,
} from "@/lib/assignments";
import { requireRole } from "@/lib/authz";
import { dateTime, toLocalInput } from "@/lib/dates";
import { displayTitle, materialHref } from "@/lib/materials";
import {
  assignmentOptions,
  getAssignmentAdmin,
  type AssignmentAdmin,
} from "@/server/assignments";
import { tutorStudentCount } from "@/server/ai-tutor";
import { criteriaSummary } from "@/server/criteria";
import {
  deleteDraftAction,
  publishAssignmentAction,
  saveAssignmentAction,
  unpublishAssignmentAction,
} from "../actions";
import { setAssignmentTutorAction } from "../actions";
import { startCriteriaAction } from "./criteria/actions";

export const metadata: Metadata = { title: "Assignment · Schola" };

const LIST = "/instructor/assignments";
/** The details form; the resource and concept checkboxes in the other card belong to it. */
const FORM = "assignment-form";

const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? "" : "s"}`;

type Options = Awaited<ReturnType<typeof assignmentOptions>>;
type Criteria = Awaited<ReturnType<typeof criteriaSummary>>;
type Question = AssignmentAdmin["questions"][number];

// WF-13 · Assignment creation and setup (FR-043, FR-044 · NFR-08).
export default async function AssignmentPage({
  params,
  searchParams,
}: {
  params: Promise<{ assignmentId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { assignmentId } = await params;
  const user = await requireRole("INSTRUCTOR");
  const query = await searchParams;
  // An assignment of a course the instructor does not teach does not exist for them.
  const assignment = await getAssignmentAdmin(user.id, assignmentId);
  if (!assignment) notFound();
  const [options, criteria, tutorStudents] = await Promise.all([
    assignmentOptions(assignment.course.id),
    criteriaSummary(assignment.id),
    tutorStudentCount(assignment.id),
  ]);
  const now = new Date();
  const state = assignmentState(assignment, now);
  const flash = <Flash notice={param(query.notice)} error={param(query.error)} />;

  const hiddenFields = (
    <>
      <input type="hidden" name="courseId" value={assignment.course.id} />
      <input type="hidden" name="assignmentId" value={assignment.id} />
    </>
  );

  if (state !== "DRAFT") {
    const sectionSize =
      assignment.course.sections.find((s) => s.id === assignment.section.id)?.students ?? 0;
    const started = assignment.submitted + assignment.drafts;
    return (
      <>
        <PageHeader
          title={assignment.title}
          subtitle={`${assignment.course.code} · ${assignment.section.name}`}
          back={{ href: LIST, label: "Assignments" }}
          actions={
            <Pill tone={state === "OPEN" ? "green" : "amber"}>{ASSIGNMENT_STATE_LABEL[state]}</Pill>
          }
        />
        {flash}
        <Split>
          <Card title="Assignment details">
            <Stack>
              <DetailList
                items={[
                  {
                    label: "Course",
                    value: `${assignment.course.code} · ${assignment.course.title}`,
                  },
                  { label: "Section", value: assignment.section.name },
                  {
                    label: "Deadline",
                    value: assignment.dueAt ? dateTime(assignment.dueAt) : "—",
                  },
                  {
                    label: "Published",
                    value: assignment.publishedAt ? dateTime(assignment.publishedAt) : "—",
                  },
                  {
                    label: "Total",
                    value: `${plural(assignment.questions.length, "question")}, ${plural(assignment.points, "point")}`,
                  },
                  {
                    label: "Submissions",
                    value: `${assignment.submitted} of ${plural(sectionSize, "student")} submitted${
                      assignment.drafts > 0 ? `, ${plural(assignment.drafts, "draft")} in progress` : ""
                    }`,
                  },
                ]}
              />
              {assignment.instructions && (
                <>
                  <Subheading divider>Instructions</Subheading>
                  <Text preserve>{assignment.instructions}</Text>
                </>
              )}
              <Subheading divider>Questions</Subheading>
              {assignment.questions.map((question, index) => (
                <Panel
                  key={question.id}
                  title={`Question ${index + 1}`}
                  action={
                    <Inline>
                      <Pill tone="neutral">{QUESTION_TYPE_LABEL[question.type]}</Pill>
                      <Pill>{plural(question.maxPoints, "point")}</Pill>
                    </Inline>
                  }
                >
                  <Stack gap="sm">
                    <Text preserve>{question.prompt}</Text>
                    {question.conceptName && (
                      <Text tone="muted" size="xs">
                        Concept tested: {question.conceptName}
                      </Text>
                    )}
                    {question.hints.map((hint, hintIndex) => (
                      <Text key={hintIndex} tone="muted" size="xs">
                        Approved hint {hintIndex + 1}: {hint}
                      </Text>
                    ))}
                  </Stack>
                </Panel>
              ))}
              <Subheading divider>Change this assignment</Subheading>
              {started > 0 ? (
                <Text tone="muted">
                  {plural(started, "student")} already started or submitted this assignment, so
                  its questions can no longer change.
                </Text>
              ) : (
                <>
                  <Text tone="muted">
                    A published assignment is locked. Return it to draft to change it; students
                    stop seeing it until you publish again.
                  </Text>
                  <form action={unpublishAssignmentAction}>
                    {hiddenFields}
                    <SubmitButton variant="outline" pendingLabel="Returning…">
                      Return to draft
                    </SubmitButton>
                  </form>
                </>
              )}
            </Stack>
          </Card>
          <Stack>
            <Card title="Resources and assessment criteria">
              <Associations assignment={assignment} options={options} criteria={criteria} />
            </Card>
            <AskAiSettings
              assignmentId={assignment.id}
              courseId={assignment.course.id}
              enabled={assignment.aiTutorEnabled}
              students={tutorStudents}
            />
          </Stack>
        </Split>
      </>
    );
  }

  const missing = publishProblems(
    { dueAt: assignment.dueAt, questionCount: assignment.questions.length },
    now
  );

  return (
    <>
      <PageHeader
        title="Create an assignment"
        subtitle="Define the task before publishing"
        back={{ href: LIST, label: "Assignments" }}
        actions={<Pill tone="neutral">{ASSIGNMENT_STATE_LABEL.DRAFT}</Pill>}
      />
      {flash}
      <Split>
        <Card title="Assignment details">
          {/* Keyed on the last save, so the fields show what was saved. */}
          <form id={FORM} action={saveAssignmentAction} key={assignment.updatedAt.getTime()}>
            {hiddenFields}
            <Stack>
              <Field
                label="Course"
                htmlFor="course"
                hint="The course cannot change once the draft exists."
              >
                <TextInput
                  id="course"
                  readOnly
                  disabled
                  value={`${assignment.course.code} · ${assignment.course.title}`}
                />
              </Field>
              <Field label="Assignment" htmlFor="title">
                <TextInput
                  id="title"
                  name="title"
                  required
                  minLength={2}
                  maxLength={MAX_TITLE}
                  defaultValue={assignment.title}
                />
              </Field>
              <Columns>
                <Field
                  label="Deadline"
                  htmlFor="dueAt"
                  hint="Students can submit until this moment."
                >
                  <TextInput
                    id="dueAt"
                    name="dueAt"
                    type="datetime-local"
                    defaultValue={assignment.dueAt ? toLocalInput(assignment.dueAt) : ""}
                  />
                </Field>
                <Field label="Section" htmlFor="sectionId">
                  <Select id="sectionId" name="sectionId" defaultValue={assignment.section.id}>
                    {assignment.course.sections.map((section) => (
                      <option key={section.id} value={section.id}>
                        {assignment.course.code} · {section.name} (
                        {plural(section.students, "student")})
                      </option>
                    ))}
                  </Select>
                </Field>
              </Columns>
              <Field
                label="Instructions"
                htmlFor="instructions"
                hint="Shown to students above the questions."
              >
                <TextArea
                  id="instructions"
                  name="instructions"
                  rows={4}
                  maxLength={MAX_INSTRUCTIONS}
                  defaultValue={assignment.instructions}
                  placeholder="What students should do, how long the answer should be, what to cite."
                />
              </Field>

              <Subheading divider>
                Questions · {plural(assignment.questions.length, "question")},{" "}
                {plural(assignment.points, "point")}
              </Subheading>
              {assignment.questions.map((question, index) => (
                <QuestionFields
                  key={question.id}
                  prefix={`q-${question.id}`}
                  title={`Question ${index + 1}`}
                  question={question}
                  concepts={options.concepts}
                />
              ))}
              <QuestionFields prefix="new" title="Add a question" concepts={options.concepts} />
              <Text tone="muted" size="xs">
                Saving keeps the question you added and gives you an empty block for the next one.
              </Text>

              <Inline justify="between">
                <SubmitButton
                  variant="outline"
                  formAction={saveAssignmentAction}
                  pendingLabel="Saving…"
                >
                  Save draft
                </SubmitButton>
                <SubmitButton formAction={publishAssignmentAction} pendingLabel="Publishing…">
                  Publish assignment
                </SubmitButton>
              </Inline>
            </Stack>
          </form>
        </Card>

        <Stack>
          <Card title="Resources and assessment criteria">
            <Associations assignment={assignment} options={options} criteria={criteria} editable />
          </Card>
          <AskAiSettings
            assignmentId={assignment.id}
            courseId={assignment.course.id}
            enabled={assignment.aiTutorEnabled}
            students={tutorStudents}
          />
          <Card title="Before you publish">
            <Stack>
              {missing.length === 0 ? (
                <Callout tone="ok">
                  Ready to publish for {assignment.section.name}. Students can then see it and
                  submit until the deadline.
                </Callout>
              ) : (
                <Callout tone="warning">
                  {missing.map((problem) => (
                    <p key={problem}>{problem}</p>
                  ))}
                </Callout>
              )}
              {!criteria.approvedAt && (
                <Callout>
                  The grading rubric is not approved yet. You can define it now or any time before
                  the deadline; grades are only drafted from an approved rubric.
                </Callout>
              )}
              <form action={deleteDraftAction}>
                {hiddenFields}
                <SubmitButton variant="destructive" pendingLabel="Deleting…">
                  Delete this draft
                </SubmitButton>
              </form>
            </Stack>
          </Card>
        </Stack>
      </Split>
    </>
  );
}

/** The fields of one question; without `question` it is the "Add a question" block. */
function QuestionFields({
  prefix,
  title,
  question,
  concepts,
}: {
  prefix: string;
  title: string;
  question?: Question;
  /** The published concepts of the course a question can test. */
  concepts: { id: string; name: string }[];
}) {
  return (
    <Panel
      title={title}
      tone={question ? "plain" : "dashed"}
      action={
        question && (
          <CheckItem
            compact
            id={`${prefix}-remove`}
            name={`${prefix}-remove`}
            value="1"
            label="Remove"
          />
        )
      }
    >
      <Stack gap="sm">
        {question && <input type="hidden" name="questionId" value={question.id} />}
        <Columns>
          <Field label="Question type" htmlFor={`${prefix}-type`}>
            <Select
              id={`${prefix}-type`}
              name={`${prefix}-type`}
              defaultValue={question?.type ?? "WRITTEN"}
            >
              {QUESTION_TYPES.map((type) => (
                <option key={type} value={type}>
                  {QUESTION_TYPE_LABEL[type]}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Points" htmlFor={`${prefix}-points`}>
            <TextInput
              id={`${prefix}-points`}
              name={`${prefix}-points`}
              type="number"
              min={0.5}
              max={MAX_POINTS}
              step={0.5}
              defaultValue={question?.maxPoints ?? DEFAULT_POINTS}
            />
          </Field>
        </Columns>
        <Field label="Question" htmlFor={`${prefix}-prompt`}>
          <TextArea
            id={`${prefix}-prompt`}
            name={`${prefix}-prompt`}
            rows={3}
            maxLength={MAX_PROMPT}
            defaultValue={question?.prompt ?? ""}
            placeholder={question ? undefined : "Write the question students will answer."}
          />
        </Field>
        {/* FR-056: lets class insights show the concepts on which marks were lost. */}
        <Field
          label="Concept tested (optional)"
          htmlFor={`${prefix}-concept`}
          hint="Used for the class statistics once grades are approved."
        >
          <Select
            id={`${prefix}-concept`}
            name={`${prefix}-concept`}
            defaultValue={question?.conceptId ?? ""}
          >
            <option value="">No concept</option>
            {concepts.map((concept) => (
              <option key={concept.id} value={concept.id}>
                {concept.name}
              </option>
            ))}
          </Select>
        </Field>
        {/* FR-022: the only hints students get on graded work are the ones written here. */}
        <Field
          label="Guiding hints (optional)"
          htmlFor={`${prefix}-hints`}
          hint={`One per line, at most ${MAX_HINTS}. Students can ask for them one at a time while the assignment is open. Do not give the answer away.`}
        >
          <TextArea
            id={`${prefix}-hints`}
            name={`${prefix}-hints`}
            rows={2}
            defaultValue={question?.hints.join("\n") ?? ""}
          />
        </Field>
      </Stack>
    </Panel>
  );
}

/**
 * FR-044: the course resources and concepts the assignment is associated
 * with — checkboxes of the details form on a draft, a plain list once published.
 */
function Associations({
  assignment,
  options,
  criteria,
  editable,
}: {
  assignment: AssignmentAdmin;
  options: Options;
  criteria: Criteria;
  editable?: boolean;
}) {
  const materialIds = new Set(assignment.materialIds);
  const conceptIds = new Set(assignment.conceptIds);
  const materials = editable
    ? options.materials
    : options.materials.filter((m) => materialIds.has(m.id));
  const concepts = editable ? options.concepts : options.concepts.filter((c) => conceptIds.has(c.id));
  const uncovered = uncoveredConcepts(
    options.concepts.filter((c) => conceptIds.has(c.id)),
    assignment.materialIds,
    options.sources
  );
  const covers = (names: string[]) =>
    names.length > 0 ? `Covers ${names.join(", ")}` : "No concept mapped to this file yet";

  return (
    <Stack>
      <Subheading>Course resources</Subheading>
      {materials.length === 0 ? (
        <EmptyState title={editable ? "No resources in this course yet" : "No resources chosen"}>
          {editable
            ? "Upload materials on the course page, then choose them here."
            : "Return the assignment to draft to choose resources."}
        </EmptyState>
      ) : (
        <Stack gap="sm" as="ul">
          {materials.map((material) => (
            <li key={material.id}>
              {editable ? (
                <CheckItem
                  form={FORM}
                  id={`material-${material.id}`}
                  name="materialId"
                  value={material.id}
                  defaultChecked={materialIds.has(material.id)}
                  label={displayTitle(material.fileName)}
                  description={covers(material.covers)}
                />
              ) : (
                <Panel tone="tint">
                  <ExternalLink href={materialHref(material.id)}>
                    {displayTitle(material.fileName)}
                  </ExternalLink>
                  <Text tone="muted" size="xs">
                    {covers(material.covers)}
                  </Text>
                </Panel>
              )}
            </li>
          ))}
        </Stack>
      )}

      <Subheading divider>Concepts</Subheading>
      {concepts.length === 0 ? (
        <EmptyState title={editable ? "No published concepts yet" : "No concepts chosen"}>
          {editable
            ? "Publish the concept list of this course first."
            : "Return the assignment to draft to choose concepts."}
        </EmptyState>
      ) : editable ? (
        <Stack gap="sm" as="ul">
          {concepts.map((concept) => (
            <li key={concept.id}>
              <CheckItem
                form={FORM}
                id={`concept-${concept.id}`}
                name="conceptId"
                value={concept.id}
                defaultChecked={conceptIds.has(concept.id)}
                label={
                  <>
                    {concept.emphasized && <EmphasisStar />} {concept.name}
                  </>
                }
              />
            </li>
          ))}
        </Stack>
      ) : (
        <Inline as="ul">
          {concepts.map((concept) => (
            <li key={concept.id}>
              <Pill>{concept.name}</Pill>
            </li>
          ))}
        </Inline>
      )}

      {/* Source coverage: does a chosen resource cover each chosen concept? */}
      {conceptIds.size > 0 &&
        (uncovered.length > 0 ? (
          <Callout tone="warning">
            No chosen resource covers {uncovered.map((c) => c.name).join(", ")}. Students will have
            no source to open for {uncovered.length === 1 ? "it" : "them"}.
          </Callout>
        ) : (
          <Callout tone="ok">Every chosen concept is covered by a chosen resource.</Callout>
        ))}

      <Subheading divider>Grading criteria</Subheading>
      <GradingCriteria assignment={assignment} criteria={criteria} />
    </Stack>
  );
}

/** FR-045–047: the approved rubric, or the way into the saved criteria conversation. */
function GradingCriteria({
  assignment,
  criteria,
}: {
  assignment: AssignmentAdmin;
  criteria: Criteria;
}) {
  const href = `/instructor/assignments/${assignment.id}/criteria`;
  if (criteria.approvedAt) {
    return (
      <Stack>
        <Stack gap="sm">
          {criteria.criteria.map((criterion) => (
            <WeightRow key={criterion.name} label={criterion.name} weight={criterion.weight} />
          ))}
        </Stack>
        <Text tone="muted" size="xs">
          Rubric approved {dateTime(criteria.approvedAt)}.
          {criteria.requiredConcepts.length > 0 &&
            ` Required concepts: ${criteria.requiredConcepts.join(", ")}.`}
        </Text>
        <LinkButton href={href} variant="outline">
          Review grading criteria
        </LinkButton>
      </Stack>
    );
  }
  if (criteria.started) {
    return (
      <Stack>
        <Callout tone="warning">
          The criteria conversation has started, but the rubric is not approved yet.
        </Callout>
        <LinkButton href={href}>Continue grading criteria</LinkButton>
      </Stack>
    );
  }
  return (
    <Stack>
      <Text tone="muted">
        The instructor defines acceptable answers and terms through a saved chat.
      </Text>
      <form action={startCriteriaAction}>
        <input type="hidden" name="courseId" value={assignment.course.id} />
        <input type="hidden" name="assignmentId" value={assignment.id} />
        <SubmitButton pendingLabel="Starting…">Define grading criteria</SubmitButton>
      </form>
    </Stack>
  );
}

/** "Ask AI" for students on this assignment: off by default; conversations are readable here. */
function AskAiSettings({
  assignmentId,
  courseId,
  enabled,
  students,
}: {
  assignmentId: string;
  courseId: string;
  enabled: boolean;
  students: number;
}) {
  return (
    <Card title="Ask AI for students">
      <Stack gap="sm">
        <Inline>
          <Pill tone={enabled ? "green" : "neutral"}>{enabled ? "On" : "Off"}</Pill>
        </Inline>
        <Text tone="muted">
          A tutor that explains concepts, gives hints and asks guiding questions about this
          assignment. It never gives the answer or writes the student&apos;s response. Students are
          told that you can read their conversations.
        </Text>
        <form action={setAssignmentTutorAction}>
          <input type="hidden" name="courseId" value={courseId} />
          <input type="hidden" name="assignmentId" value={assignmentId} />
          <input type="hidden" name="enabled" value={enabled ? "off" : "on"} />
          <SubmitButton variant="outline" pendingLabel="Saving…">
            {enabled ? "Turn off Ask AI" : "Turn on Ask AI"}
          </SubmitButton>
        </form>
        {students > 0 && (
          <LinkButton href={`/instructor/assignments/${assignmentId}/ai`} variant="outline">
            Read conversations ({students} student{students === 1 ? "" : "s"})
          </LinkButton>
        )}
      </Stack>
    </Card>
  );
}
