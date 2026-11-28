import { notFound } from "next/navigation";
import { requireCourseInstructor } from "@/lib/authz";
import { displayTimestamp } from "@/lib/lms";
import { routeId } from "@/server/actions";
import { liveLearningAi } from "@/server/learning-ai";
import { conversation, sessionFor } from "@/server/repositories/hints";
import { teacherQuestion } from "@/server/repositories/questions";
import { Area, Input, type PageQuery } from "@/components/shared/lms";
import { ChatMessage, Split, Stack, Text } from "@/components/shared/layout";
import { SubmitButton } from "@/components/shared/submit-button";
import { Card, Flash, PageHeader, Pill } from "@/components/shared/ui";
import { hintSessionAction } from "../../../actions";

export default async function HintSessionPage({ params, searchParams }: {
  params: Promise<{ courseId: string; questionId: string; sessionId: string }>; searchParams: PageQuery;
}) {
  const raw = await params;
  const course = routeId(raw.courseId);
  const question = routeId(raw.questionId);
  const session = routeId(raw.sessionId);
  const { id } = await requireCourseInstructor(course);
  const [row, prompt, { notice, error }] = await Promise.all([sessionFor(id, session), teacherQuestion(id, question), searchParams]);
  if (!row || !prompt || row.question_id !== question) notFound();
  const history = await conversation(session);
  const last = history.at(-1);
  const back = `/instructor/courses/${course}/questions/${question}`;
  return <>
    <PageHeader title="Hint authoring" subtitle={prompt.question_text} back={{ href: back, label: "Question and hints" }} />
    <Flash notice={notice} error={error} />
    <Split>
      <Card title="Conversation" action={<Pill>{row.status}</Pill>}><Stack gap="sm">
        {history.map((turn) => <ChatMessage key={turn.turn_number} author={turn.speaker === "teacher" ? "Instructor" : turn.speaker === "AI assistant" ? "Schola · AI"
            : turn.speaker === "local assistant" ? "Schola · local scaffold" : "Schola"}
          tone={turn.speaker === "teacher" ? "person" : "schola"} meta={displayTimestamp(turn.logged_at)}>{turn.message}</ChatMessage>)}
        {row.status === "In progress" && last && <form action={hintSessionAction.bind(null, course, question, session, "reply")}><Stack gap="sm">
          <input type="hidden" name="last" value={last.turn_number} />
          <Area name="reply" label="Your teaching guidance" maxLength={2000} required />
          <SubmitButton pendingLabel="Saving…">Send guidance</SubmitButton>
        </Stack></form>}
      </Stack></Card>
      <Card title={row.status === "Completed" ? "Published hint" : "Review hint"}><Stack>
        {row.status === "Completed" && <Text preserve>{row.content ?? "No linked hint was saved in this session."}</Text>}
        {row.status === "In progress" && <>
          <Text tone="muted">{liveLearningAi() ? "Schola will try the configured AI provider using your guidance and earlier hint reviews. A local scaffold is available if the request fails." : "Schola will prepare a local scaffold for you to revise using your teaching guidance."}</Text>
          {last && history.some((turn) => turn.speaker === "teacher") && <form action={hintSessionAction.bind(null, course, question, session, "draft")}>
            <input type="hidden" name="last" value={last.turn_number} />
            <SubmitButton pendingLabel="Drafting…">Generate draft</SubmitButton>
          </form>}
        </>}
        {row.status === "Draft ready" && <form action={hintSessionAction.bind(null, course, question, session, "approve")}><Stack gap="sm">
          <Area label="Hint to publish" name="content" rows={7} maxLength={2000} defaultValue={last?.message} required hint="Keep the hint focused on a next step and check that it does not reveal the answer." />
          <Input label="Progressive hint level" name="level" type="number" min={1} max={3} defaultValue={1} required />
          <SubmitButton pendingLabel="Approving…">Approve hint</SubmitButton>
        </Stack></form>}
      </Stack></Card>
    </Split>
  </>;
}
