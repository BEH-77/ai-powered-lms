import { notFound } from "next/navigation";
import { requireCourseInstructor } from "@/lib/authz";
import { displayTimestamp, points } from "@/lib/lms";
import { routeId } from "@/server/actions";
import { feedback, listHints, sessions } from "@/server/repositories/hints";
import { teacherQuestion } from "@/server/repositories/questions";
import { Area, Fold, InfoRow, Input, type PageQuery } from "@/components/shared/lms";
import { DetailList, Split, Stack, Text, TextLink } from "@/components/shared/layout";
import { QuestionEditor } from "@/components/shared/question-editor";
import { SubmitButton } from "@/components/shared/submit-button";
import { Card, Flash, PageHeader, Pill } from "@/components/shared/ui";
import { questionAction, rateHintAction, startHintAction } from "../actions";

export default async function QuestionPage({ params, searchParams }: { params: Promise<{ courseId: string; questionId: string }>; searchParams: PageQuery }) {
  const raw = await params;
  const course = routeId(raw.courseId);
  const question = routeId(raw.questionId);
  const { id } = await requireCourseInstructor(course);
  const row = await teacherQuestion(id, question);
  if (!row) notFound();
  const [hints, history, reviews, { notice, error }] = await Promise.all([listHints(question), sessions(id, question), feedback(id, question), searchParams]);
  const bank = `/instructor/courses/${course}/questions`;
  return <>
    <PageHeader title="Question preview" subtitle={`${row.kind} · ${row.difficulty} · ${points(row.points)} points`} back={{ href: bank, label: "Question bank" }} />
    <Flash notice={notice} error={error} />
    <Split>
      <Stack>
        <Card title="Question"><Stack>
          <Text strong preserve>{row.question_text}</Text>
          {row.kind === "MCQ" && <>
            <Text tone="muted">{row.multiple ? "Multiple selections allowed" : "Single selection"}</Text>
            <ul>{row.options.map((option) => <li key={option.option_id}><InfoRow title={`${option.label}. ${option.text}`}>{option.correct && <Pill tone="green">Correct</Pill>}</InfoRow></li>)}</ul>
          </>}
          {row.kind === "Short answer" && <DetailList items={[
            { label: "Model answer", value: row.model_answer },
            { label: "Accepted alternatives", value: row.accepted.length ? <ul>{row.accepted.map((answer, index) => <li key={index}>{answer}</li>)}</ul> : "—" },
          ]} />}
          {row.kind === "Essay" && <Text tone="muted">Minimum words {row.min_words ?? "—"} · Maximum words {row.max_words ?? "—"}</Text>}
          {row.grading_rubric && <DetailList items={[{ label: "Rubric", value: row.grading_rubric }]} />}
          {row.locked ? <Text tone="muted">This question has been published or attempted. Create a new bank question to revise it.</Text>
            : <Fold label="Edit question"><QuestionEditor action={questionAction.bind(null, course, question)} kind={row.kind} question={row} /></Fold>}
        </Stack></Card>
        <Card title="Approved hints and teacher reviews"><Stack gap="sm">
          {!hints.length && <Text tone="muted">No hints have been approved.</Text>}
          {hints.map((hint) => <Fold key={hint.hint_id} label={`Level ${hint.hint_level} · ${hint.source}`}><Stack gap="sm">
            <Text preserve>{hint.content}</Text>
            <ul>{reviews.filter((review) => review.hint_id === hint.hint_id).map((review) => <li key={review.feedback_id}>
              <InfoRow title={review.comment ?? "Rating"} detail={displayTimestamp(review.created_at)}><Pill tone={review.rating <= 2 ? "amber" : "neutral"}>{review.rating}/5</Pill></InfoRow>
            </li>)}</ul>
            <form action={rateHintAction.bind(null, course, question, hint.hint_id)}><Stack gap="sm">
              <Input label="Hint rating (1–5)" name="rating" type="number" min={1} max={5} required />
              <Area label="Quality comments" name="comment" maxLength={1000} />
              <SubmitButton pendingLabel="Saving…">Save feedback</SubmitButton>
            </Stack></form>
          </Stack></Fold>)}
        </Stack></Card>
      </Stack>
      <Card title="Hint authoring"><Stack>
        <form action={startHintAction.bind(null, course, question)}><SubmitButton pendingLabel="Starting…">Start authoring session</SubmitButton></form>
        {!history.length && <Text tone="muted">Discuss a teaching approach, generate a draft, then approve a scaffolded hint.</Text>}
        <ul>{history.map((session) => <li key={session.session_id}><InfoRow
          title={<TextLink href={`${bank}/${question}/hints/${session.session_id}`}>{displayTimestamp(session.started_at)}</TextLink>}
          detail={session.hint_level === null ? undefined : `Produced level ${session.hint_level}`}><Pill>{session.status}</Pill></InfoRow></li>)}</ul>
      </Stack></Card>
    </Split>
  </>;
}
