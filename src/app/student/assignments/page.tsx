import { notFound } from "next/navigation";
import { requireRole } from "@/lib/authz";
import { displayTimestamp, points, validId } from "@/lib/lms";
import { isAssignmentOpen } from "@/server/assignments";
import { canPractice } from "@/server/submissions";
import { liveLearningAi } from "@/server/learning-ai";
import { studentAssignment, studentAssignments } from "@/server/repositories/assignments";
import { listResources } from "@/server/repositories/courses";
import { hintLevelsForAssignment } from "@/server/repositories/hints";
import { assignmentQuestions } from "@/server/repositories/questions";
import { attemptsFor } from "@/server/repositories/submissions";
import { AttemptHistory } from "@/components/shared/attempt-history";
import { Book } from "@/components/shared/book";
import { Area, AssignmentRows, type PageQuery } from "@/components/shared/lms";
import { CheckItem } from "@/components/shared/form";
import { DetailList, Inline, Stack, Text, TextLink } from "@/components/shared/layout";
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
  const due = rows.filter((row) => !row.submitted_at && isAssignmentOpen(row)).reverse();
  const past = rows.filter((row) => row.submitted_at || !isAssignmentOpen(row));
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
  const [questions, resources, hints, history] = await Promise.all([
    assignmentQuestions(assignment),
    listResources(row.course_id),
    hintLevelsForAssignment(assignment, row.submission_id),
    row.submission_id === null ? [] : attemptsFor(row.submission_id, assignment),
  ]);
  const working = row.submitted_at === null && isAssignmentOpen(row);
  const practice = canPractice(row);
  const editable = working || (practice && !row.is_archived);
  const reviewed = row.submission_status === "Graded";
  const completed = new Set(history.map((attempt) => attempt.question_id));
  const ready = questions.length > 0 && questions.length === row.question_count && completed.size === questions.length;
  const found = questions.findIndex((q) => q.question_id === validId(param(query.question)));
  const related = row.module_id === null ? [] : resources.filter((resource) => resource.module_id === row.module_id);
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
        {related.length > 0 && <Inline as="ul">{related.map((resource) => <li key={resource.resource_id}>
          <TextLink href={`/student/courses/${row.course_id}/materials/${resource.resource_id}`}>{resource.title}</TextLink>
        </li>)}</Inline>}
        {practice && <Text tone="muted">New practice attempts leave your handed-in answers and grade intact.</Text>}
      </Stack></Card>
      {questions.length > 0 && <Card title="Questions">
        <Book key={`${assignment}-${found}-${history.length}-${hints.filter((hint) => hint.requested_at).length}`}
          initialPage={found + 1}
          cover={{ eyebrow: row.code, title: row.title, details: [{ label: "Questions", value: String(questions.length) }] }}
          pages={questions.map((question) => {
            const attempts = history.filter((item) => item.question_id === question.question_id);
            const levels = hints.filter((hint) => hint.question_id === question.question_id);
            const next = levels.find((hint) => hint.requested_at === null);
            return {
              id: String(question.question_id),
              label: `Question ${question.position}`,
              meta: <Pill>{question.kind} · {points(question.points)} points</Pill>,
              unfinished: working && !completed.has(question.question_id),
              content: <Stack gap="sm">
                <Text strong preserve>{question.question_text}</Text>
                {question.kind === "Essay" && <>
                  <Text tone="muted">Minimum words {question.min_words ?? "—"} · Maximum words {question.max_words ?? "—"}</Text>
                  {editable && liveLearningAi() && <Text tone="muted">The prompt, rubric and your answer may be sent to the configured AI provider for a score suggestion. Keep personal details out of your answer.</Text>}
                </>}
                <ul>{levels.filter((hint) => hint.requested_at !== null).map((hint) => <li key={hint.hint_id}><Text preserve>Level {hint.hint_level} hint · {hint.content}</Text></li>)}</ul>
                {levels.length > 0 && <Text tone="muted">Hint levels available: {levels.map((hint) => hint.hint_level).join(", ")}</Text>}
                {next && !row.is_archived && (editable || row.submitted_at) && <form action={hintAction.bind(null, assignment, question.question_id, next.hint_level)}>
                  <SubmitButton variant="outline" pendingLabel="Opening…">Reveal level {next.hint_level} hint</SubmitButton>
                </form>}
                {editable ? <TimedAnswerForm action={attemptAction.bind(null, assignment, question.question_id)}>
                  <Stack gap="sm">
                    <input type="hidden" name="previous" value={attempts[0]?.attempt_number ?? 0} />
                    {question.kind === "MCQ"
                      ? <fieldset><legend>{question.multiple ? "Select all that apply" : "Choose one answer"}</legend>
                        <Stack gap="sm">{question.options.map((option) => question.multiple
                          ? <CheckItem key={option.option_id} id={`option-${option.option_id}`} name="option" value={String(option.option_id)} label={`${option.label}. ${option.text}`} />
                          : <label key={option.option_id}><input type="radio" name="option" value={option.option_id} required /> {option.label}. {option.text}</label>)}</Stack>
                      </fieldset>
                      : <Area label={`Your answer to question ${question.position}`} name="answer" maxLength={2000} rows={question.kind === "Essay" ? 7 : 3} required />}
                    <SubmitButton pendingLabel="Saving…">{attempts.length ? "Save retry" : "Save answer"}</SubmitButton>
                  </Stack>
                </TimedAnswerForm> : question.kind === "MCQ" && <ul>{question.options.map((option) =>
                  <li key={option.option_id}><Text>{option.label}. {option.text}</Text></li>)}</ul>}
                <AttemptHistory attempts={attempts} submittedAt={row.submitted_at} scoreVisible={row.submitted_at !== null} showSuggestions={reviewed} />
              </Stack>,
            };
          })} />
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
