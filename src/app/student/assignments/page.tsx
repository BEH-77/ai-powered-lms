import { notFound } from "next/navigation";
import { requireRole } from "@/lib/authz";
import { displayTimestamp, points, utcTimestamp, validId } from "@/lib/lms";
import { assignmentAvailability } from "@/lib/assignment-availability";
import { liveLearningAi } from "@/server/learning-ai";
import { studentAssignment, studentAssignments } from "@/server/repositories/assignments";
import { listResources } from "@/server/repositories/courses";
import { availableHints } from "@/server/repositories/hints";
import { assignmentOutline, assignmentQuestions } from "@/server/repositories/questions";
import { attemptPageSize, completedQuestions, questionAttemptPage } from "@/server/repositories/submissions";
import { AttemptHistory } from "@/components/shared/attempt-history";
import { Area, AssignmentRows, type PageQuery } from "@/components/shared/lms";
import { CheckItem } from "@/components/shared/form";
import { DetailList, Inline, Stack, Subheading, Text, TextLink } from "@/components/shared/layout";
import { QuestionNavigation, questionHref } from "@/components/shared/question-navigation";
import { QuestionPanel } from "@/components/shared/question-panel";
import { SubmitButton } from "@/components/shared/submit-button";
import { TimedAnswerForm } from "@/components/shared/timed-answer-form";
import { Card, Flash, PageHeader, Pill, param } from "@/components/shared/ui";
import { attemptAction, handInAction, hintAction } from "./actions";

export default async function StudentAssignments({ searchParams }: { searchParams: PageQuery }) {
  const user = await requireRole("STUDENT");
  const query = await searchParams;
  const requested = param(query.open);
  if (requested !== undefined) {
    const selected = validId(requested);
    if (selected === null) notFound();
    return <AssignmentDetail student={user.id} assignment={selected} query={query} />;
  }
  const rows = await studentAssignments(user.id);
  const now = utcTimestamp();
  const due = rows.filter((row) => assignmentAvailability(row, now) === "working").reverse();
  const past = rows.filter((row) => assignmentAvailability(row, now) !== "working");
  return <>
    <PageHeader title="Course assignments" subtitle="Answer questions, hand in work and review your attempts" />
    <Stack>
      <Card title="Assignments due"><AssignmentRows assignments={due} area="student" /></Card>
      <Card title="Handed-in and closed assignments"><AssignmentRows assignments={past} area="student" /></Card>
    </Stack>
  </>;
}

async function AssignmentDetail({ student, assignment, query }: {
  student: number; assignment: number; query: Awaited<PageQuery>;
}) {
  const row = await studentAssignment(student, assignment);
  if (!row) notFound();
  const [questions, resources, answered] = await Promise.all([
    assignmentOutline(assignment),
    row.module_id === null ? [] : listResources(row.course_id, row.module_id),
    row.submission_id === null ? [] : completedQuestions(row.submission_id, assignment),
  ]);
  const completed = new Set(answered.map(({ question_id }) => question_id));
  const availability = assignmentAvailability(row);
  const working = availability === "working";
  const practice = availability === "practice";
  const reviewed = row.submission_status === "Graded";
  const ready = questions.length > 0 && questions.length === row.question_count && completed.size === questions.length;
  const requestedQuestion = validId(param(query.question));
  const selected = questions.find((question) => question.question_id === requestedQuestion) ?? questions[0];
  const page = Math.max(0, Math.min(validId(param(query.history)) ?? 0, 4096));
  const [active, levels, history] = selected ? await Promise.all([
    assignmentQuestions(assignment, selected.question_id),
    availableHints(selected.question_id, row.submission_id),
    row.submission_id === null ? [] : questionAttemptPage(row.submission_id, assignment, selected.question_id, page),
  ]) : [[], [], []];
  const question = active[0];
  const nextHint = levels.find((hint) => hint.requested_at === null);
  const previous = answered.find((item) => item.question_id === question?.question_id)?.attempt_number ?? 0;
  const historyHref = (index: number) => {
    const [path, anchor] = questionHref(assignment, selected.question_id).split("#");
    return `${path}&history=${index}#${anchor}`;
  };

  return <>
    <PageHeader title={row.title} subtitle={`${row.code} · ${row.type} · Due ${displayTimestamp(row.due_at)}`} back={{ href: "/student/assignments", label: "Assignments" }} />
    <Flash notice={query.notice} error={query.error} />
    <Stack>
      <Card title={working ? "Assignment details" : row.submitted_at ? "Your hand-in" : "Assignment closed"}><Stack gap="sm">
        <DetailList items={[
          { label: "Course", value: <TextLink href={`/student/courses/${row.course_id}`}>{row.course_title} · Section {row.section}</TextLink> },
          { label: "Module", value: row.module_title ?? "Unassigned" },
          { label: "Maximum score", value: points(row.maximum_score) },
          ...(row.submitted_at ? [{ label: "Handed in", value: displayTimestamp(row.submitted_at) }] : []),
          ...(row.ai_score === null ? [] : [{ label: "Suggested score", value: `${points(row.ai_score)}/${points(row.maximum_score)}` }]),
          ...(row.final_score === null ? [] : [{ label: "Instructor score", value: `${points(row.final_score)}/${points(row.maximum_score)}` }]),
        ]} />
        {row.description && <Text preserve>{row.description}</Text>}
        {resources.length > 0 && <Inline as="ul">{resources.map((resource) => <li key={resource.resource_id}>
          <TextLink href={`/student/courses/${row.course_id}/materials/${resource.resource_id}`}>{resource.title}</TextLink>
        </li>)}</Inline>}
        {practice && <Text tone="muted">Practice attempts are kept separately from the answers you handed in.</Text>}
      </Stack></Card>
      {question && <Card title="Questions" action={<Pill>{completed.size}/{questions.length} answered</Pill>}>
        <QuestionNavigation assignment={assignment} questions={questions} current={question.question_id} completed={completed} />
        <QuestionPanel title={`Question ${question.position}`}>
          <Inline><Subheading>Question {question.position}</Subheading><Pill>{question.kind} · {points(question.points)} points</Pill></Inline>
          <Text strong preserve>{question.question_text}</Text>
          {question.kind === "Essay" && <>
            <Text tone="muted">Minimum words {question.min_words ?? "—"} · Maximum words {question.max_words ?? "—"}</Text>
            {(working || practice) && liveLearningAi() && <Text tone="muted">The prompt, rubric and your answer may be sent to the configured AI provider for a score suggestion. Keep personal details out of your answer.</Text>}
          </>}
          {levels.filter((hint) => hint.requested_at !== null).map((hint) =>
            <Text preserve key={hint.hint_id}>Level {hint.hint_level} hint · {hint.content}</Text>)}
          {levels.length > 0 && <Text tone="muted">Hint levels available: {levels.map((hint) => hint.hint_level).join(", ")}</Text>}
          {nextHint && availability !== "unavailable" && <form action={hintAction.bind(null, assignment, question.question_id, nextHint.hint_level)}>
            <SubmitButton variant="outline" pendingLabel="Opening…">Reveal level {nextHint.hint_level} hint</SubmitButton>
          </form>}
          {working || practice ? <TimedAnswerForm key={`${question.question_id}-${previous}`} action={attemptAction.bind(null, assignment, question.question_id)}>
            <Stack gap="sm">
              <input type="hidden" name="previous" value={previous} />
              {question.kind === "MCQ"
                ? <fieldset><legend>{question.multiple ? "Select all that apply" : "Choose one answer"}</legend>
                  <Stack gap="sm">{question.options.map((option) =>
                    <CheckItem key={option.option_id} id={`option-${option.option_id}`} type={question.multiple ? "checkbox" : "radio"}
                      name="option" value={String(option.option_id)} required={!question.multiple} label={`${option.label}. ${option.text}`} />)}</Stack>
                </fieldset>
                : <Area label={`Your answer to question ${question.position}`} name="answer" maxLength={2000} rows={question.kind === "Essay" ? 7 : 3} required />}
              <SubmitButton pendingLabel="Saving…">{previous ? "Save retry" : "Save answer"}</SubmitButton>
            </Stack>
          </TimedAnswerForm> : question.kind === "MCQ" && <ul>{question.options.map((option) =>
            <li key={option.option_id}><Text>{option.label}. {option.text}</Text></li>)}</ul>}
          {previous > 0 && <Stack gap="sm">
            <Subheading>Attempt history</Subheading>
            <AttemptHistory attempts={history.slice(0, attemptPageSize)} submittedAt={row.submitted_at} scoreVisible={row.submitted_at !== null} showSuggestions={reviewed} />
            <Inline>
              {page > 0 && <TextLink href={historyHref(page - 1)}>Newer attempts</TextLink>}
              {history.length > attemptPageSize && <TextLink href={historyHref(page + 1)}>Older attempts</TextLink>}
            </Inline>
          </Stack>}
        </QuestionPanel>
      </Card>}
      {working && <Card title="Hand in assignment">
        <form action={handInAction.bind(null, assignment)}><Stack gap="sm">
          <Text tone="muted">{completed.size} of {row.question_count} questions answered. Your latest saved attempt for each question forms your hand-in.</Text>
          <SubmitButton pendingLabel="Submitting…" disabled={!ready}>Hand in assignment</SubmitButton>
        </Stack></form>
      </Card>}
    </Stack>
  </>;
}
