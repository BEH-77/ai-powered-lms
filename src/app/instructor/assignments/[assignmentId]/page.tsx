import { notFound } from "next/navigation";
import { requireRole } from "@/lib/authz";
import { displayTimestamp } from "@/lib/lms";
import { routeId } from "@/server/actions";
import { teacherAssignment } from "@/server/repositories/assignments";
import { listModules } from "@/server/repositories/courses";
import { assignmentQuestions, availableQuestions } from "@/server/repositories/questions";
import { AssignmentEditor } from "@/components/shared/assignment-editor";
import { InfoRow, Picker, type PageQuery } from "@/components/shared/lms";
import { Inline, Split, Stack, Text, TextLink } from "@/components/shared/layout";
import { SubmitButton } from "@/components/shared/submit-button";
import { Card, Flash, LinkButton, PageHeader, Pill } from "@/components/shared/ui";
import { Button } from "@/components/ui/button";
import { assignmentAction, compositionAction } from "../actions";

export default async function AssignmentDetail({ params, searchParams }: { params: Promise<{ assignmentId: string }>; searchParams: PageQuery }) {
  const { id } = await requireRole("INSTRUCTOR");
  const assignId = routeId((await params).assignmentId);
  const assignment = await teacherAssignment(id, assignId);
  if (!assignment) notFound();
  const { course_id: course } = assignment;
  const editable = assignment.status === "Draft";
  const [modules, questions, bank, { notice, error }] = await Promise.all([
    listModules(course), assignmentQuestions(assignId), editable ? availableQuestions(id) : [], searchParams,
  ]);
  return <>
    <PageHeader title={assignment.title} subtitle={`${assignment.code} · ${assignment.type} · Due ${displayTimestamp(assignment.due_at)}`}
      back={{ href: `/instructor/courses/${course}/assignments`, label: "Course assignments" }}
      actions={<LinkButton href={`/instructor/grading/${assignId}`}>Review submissions ({assignment.submission_count})</LinkButton>} />
    <Flash notice={notice} error={error} />
    <Split>
      <Card title="Assignment questions" action={<Pill>{questions.reduce((sum, q) => sum + Math.round(Number(q.points) * 100), 0) / 100} points</Pill>}>
        <Stack gap="sm">
          {!questions.length && <Text tone="muted">Add questions from your bank, then publish the assignment.</Text>}
          {questions.map((question, index) => <InfoRow key={question.question_id}
            title={<TextLink href={`/instructor/courses/${course}/questions/${question.question_id}`}>{question.position}. {question.question_text}</TextLink>}
            detail={`${question.kind} · ${question.points} points`}>
            {editable && <form action={compositionAction.bind(null, assignId)}>
              <input type="hidden" name="question" value={question.question_id} />
              <Inline>
                <Button name="command" value="up" type="submit" variant="outline" size="sm" disabled={index === 0}>Move up</Button>
                <Button name="command" value="down" type="submit" variant="outline" size="sm" disabled={index === questions.length - 1}>Move down</Button>
                <Button name="command" value="remove" type="submit" variant="outline" size="sm">Remove</Button>
              </Inline>
            </form>}
          </InfoRow>)}
          {editable && <form action={compositionAction.bind(null, assignId)}><Stack gap="sm">
            <input type="hidden" name="command" value="add" />
            <Picker label="Add from question bank" name="question" required>
              <option value="">Choose a question</option>
              {bank.filter((candidate) => !questions.some((q) => q.question_id === candidate.question_id)).map((candidate) =>
                <option key={candidate.question_id} value={candidate.question_id}>{candidate.question_text} · {candidate.points} pt</option>)}
            </Picker>
            <SubmitButton pendingLabel="Adding…">Add question</SubmitButton>
          </Stack></form>}
          <TextLink href={`/instructor/courses/${course}/questions`}>Open question bank</TextLink>
        </Stack>
      </Card>
      <Card title="Assignment details"><AssignmentEditor action={assignmentAction.bind(null, course, assignId)} assignment={assignment} modules={modules} /></Card>
    </Split>
  </>;
}
