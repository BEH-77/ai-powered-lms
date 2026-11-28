import { requireCourseInstructor } from "@/lib/authz";
import { routeId } from "@/server/actions";
import { questionKinds } from "@/server/questions";
import { questionBank } from "@/server/repositories/questions";
import { CourseTabs } from "@/components/shared/course-tabs";
import { Input, type PageQuery } from "@/components/shared/lms";
import { Inline, RowText, Split, Stack, Text, TextLink } from "@/components/shared/layout";
import { QuestionEditor } from "@/components/shared/question-editor";
import { Card, Flash, PageHeader, RowLink, param } from "@/components/shared/ui";
import { Button } from "@/components/ui/button";
import { questionAction } from "./actions";

export default async function QuestionBankPage({ params, searchParams }: { params: Promise<{ courseId: string }>; searchParams: PageQuery }) {
  const course = routeId((await params).courseId);
  const { id } = await requireCourseInstructor(course);
  const query = await searchParams;
  const term = (param(query.q) ?? "").slice(0, 100);
  const page = Math.min(5000, Math.max(0, Math.floor(Number(param(query.page)) || 0)));
  const kind = questionKinds.find((type) => type === param(query.kind)) ?? "MCQ";
  const rows = await questionBank(id, term, page);
  const href = `/instructor/courses/${course}/questions`;
  const filter = (params: Record<string, string>) => `${href}?${new URLSearchParams({ q: term, kind, ...params })}`;
  return <>
    <PageHeader title="Question bank" subtitle="Create questions once and reuse them across your assignments" />
    <CourseTabs courseId={String(course)} current="questions" />
    <Flash notice={query.notice} error={query.error} />
    <Split>
      <Card title="My questions"><Stack>
        <form action={href}><Inline>
          <Input name="q" label="Filter questions" maxLength={100} defaultValue={term} />
          <Button type="submit">Search</Button>
        </Inline></form>
        {!rows.length && <Text tone="muted">No matching questions.</Text>}
        <ul>{rows.slice(0, 20).map((row) => <li key={row.question_id}><RowLink href={`${href}/${row.question_id}`}>
          <RowText title={row.question_text} detail={`${row.kind} · ${row.difficulty} · ${row.points} points`} />
        </RowLink></li>)}</ul>
        <Inline>
          {page > 0 && <TextLink href={filter({ page: String(page - 1) })}>Previous page</TextLink>}
          {rows.length > 20 && <TextLink href={filter({ page: String(page + 1) })}>Next page</TextLink>}
        </Inline>
      </Stack></Card>
      <Card title={`New ${kind === "MCQ" ? "multiple-choice" : kind.toLowerCase()} question`}><Stack>
        <Inline>{questionKinds.filter((type) => type !== kind).map((type) => <TextLink key={type} href={filter({ kind: type })}>{type}</TextLink>)}</Inline>
        <QuestionEditor key={kind} action={questionAction.bind(null, course, null)} kind={kind} />
      </Stack></Card>
    </Split>
  </>;
}
