import { notFound } from "next/navigation";
import { requireRole } from "@/lib/authz";
import { displayTimestamp, points, validId } from "@/lib/lms";
import { routeId } from "@/server/actions";
import { teacherAssignment } from "@/server/repositories/assignments";
import { attemptsFor, handInAttempts, teacherSubmissions } from "@/server/repositories/submissions";
import { assignmentAnswerKeys } from "@/server/repositories/questions";
import { AttemptHistory } from "@/components/shared/attempt-history";
import { Input, type PageQuery } from "@/components/shared/lms";
import { DetailList, RowText, Split, Stack, Subheading, Text } from "@/components/shared/layout";
import { SubmitButton } from "@/components/shared/submit-button";
import { Card, Flash, LinkButton, PageHeader, Pill, RowLink, param } from "@/components/shared/ui";
import { releaseGradeAction } from "../actions";

export default async function Review({ params, searchParams }: { params: Promise<{ assignmentId: string }>; searchParams: PageQuery }) {
  const { id } = await requireRole("INSTRUCTOR");
  const assignment = routeId((await params).assignmentId);
  const [details, handIns, query] = await Promise.all([teacherAssignment(id, assignment), teacherSubmissions(id, assignment), searchParams]);
  if (!details) notFound();
  const selected = param(query.submission);
  const row = selected === undefined ? handIns[0] : handIns.find((submission) => submission.submission_id === validId(selected));
  if (selected !== undefined && !row) notFound();
  const [attempts, latest] = row
    ? await Promise.all([attemptsFor(row.submission_id, assignment), handInAttempts(row.submission_id, assignment, row.submitted_at)])
    : [[], []];
  const questions = new Map((await assignmentAnswerKeys(assignment, latest.map((attempt) => attempt.question_id)))
    .map((question) => [question.question_id, question]));

  return <>
    <PageHeader title={details.title} subtitle={`${details.code} · Grade review`}
      back={{ href: "/instructor/grading", label: "Grade review" }}
      actions={<LinkButton href={`/instructor/assignments/${assignment}`}>Assignment details</LinkButton>} />
    <Flash notice={query.notice} error={query.error} />
    <Split>
      <Card title="Student hand-ins">
        {!handIns.length && <Text tone="muted">No student has handed in this assignment.</Text>}
        <ul>{handIns.map((item) => <li key={item.submission_id}>
          <RowLink href={`/instructor/grading/${assignment}?submission=${item.submission_id}`}>
            <RowText title={item.name} detail={displayTimestamp(item.submitted_at)} />
            <Pill tone={item.status === "Graded" ? "green" : "amber"}>{item.status}</Pill>
          </RowLink>
        </li>)}</ul>
      </Card>
      {row && <Card title={row.name}><Stack>
        <DetailList items={[
          { label: "Handed in", value: displayTimestamp(row.submitted_at) },
          { label: "Suggested score", value: points(row.ai_score) },
          { label: "Instructor score", value: `${points(row.final_score)}/${points(details.maximum_score)}` },
        ]} />
        {latest.length > 0 ? <form action={releaseGradeAction.bind(null, assignment, row.submission_id)}><Stack>
          {latest.map((attempt, index) => {
            const question = questions.get(attempt.question_id);
            if (!question) return null;
            return <Stack gap="sm" key={attempt.attempt_id}>
              <Subheading divider>Question {index + 1} · Handed-in attempt {attempt.attempt_number}</Subheading>
              <Text strong preserve>{question.question_text}</Text>
              {question.grading_rubric && <Text preserve>Rubric · {question.grading_rubric}</Text>}
              {question.kind === "MCQ" && <Text>Correct options · {question.options.filter((option) => option.correct).map((option) => `${option.label}. ${option.text}`).join(" · ")}</Text>}
              {question.kind === "Short answer" && <Text>Accepted answers · {[question.model_answer, ...question.accepted].join(" · ")}</Text>}
              <AttemptHistory attempts={attempts.filter((item) => item.question_id === attempt.question_id)} submittedAt={row.submitted_at} showSuggestions scoreVisible />
              <Input name={`score-${attempt.attempt_id}`} label={`Final points for question ${index + 1} (out of ${points(question.points)})`}
                type="number" min={0} max={Number(question.points)} step="0.01" defaultValue={attempt.final_score ?? attempt.ai_score ?? ""} required />
            </Stack>;
          })}
          <SubmitButton pendingLabel="Saving…">{row.status === "Graded" ? "Update final grade" : "Release final grade"}</SubmitButton>
        </Stack></form> : <Text tone="muted">This submission has no question attempts to grade.</Text>}
      </Stack></Card>}
    </Split>
  </>;
}
