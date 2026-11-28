import { requireCourseInstructor } from "@/lib/authz";
import { displayTimestamp, points, validId } from "@/lib/lms";
import { routeId } from "@/server/actions";
import { hintUsage, hintUsageDetail, snapshots, type Snapshot } from "@/server/repositories/analytics";
import { CourseTabs } from "@/components/shared/course-tabs";
import { InfoRow, type PageQuery } from "@/components/shared/lms";
import { Inline, Stack, Text, TextLink } from "@/components/shared/layout";
import { SubmitButton } from "@/components/shared/submit-button";
import { Card, Flash, PageHeader, Pill, param } from "@/components/shared/ui";
import { snapshotAction } from "../../../insights/actions";

export default async function CourseInsights({ params, searchParams }: { params: Promise<{ courseId: string }>; searchParams: PageQuery }) {
  const course = routeId((await params).courseId);
  const { id } = await requireCourseInstructor(course);
  const query = await searchParams;
  const question = validId(param(query.hintQuestion));
  const [courseRows, assignments, modules, questions, usage, evidence] = await Promise.all([
    snapshots(id, course, "course"), snapshots(id, course, "assignment"), snapshots(id, course, "module"),
    snapshots(id, course, "question"), hintUsage(id, course),
    question === null ? [] : hintUsageDetail(id, course, question),
  ]);
  const self = `/instructor/courses/${course}/insights`;
  return <>
    <PageHeader title="Class insights" subtitle="Review performance snapshots by course, assignment, module and question"
      actions={<form action={snapshotAction.bind(null, course)}><SubmitButton pendingLabel="Generating…">Generate new snapshots</SubmitButton></form>} />
    <CourseTabs courseId={String(course)} current="insights" />
    <Flash notice={query.notice} error={query.error} />
    <Stack>
      <Card title="Course performance"><SnapshotRows rows={courseRows} /></Card>
      <Card title="Assignments · Lowest success first"><SnapshotRows rows={assignments} href={(key) => `/instructor/assignments/${key}`} /></Card>
      <Card title="Modules · Lowest success first"><SnapshotRows rows={modules} href={() => `/instructor/courses/${course}/materials`} /></Card>
      <Card title="Questions · Lowest success first"><SnapshotRows rows={questions} href={(key) => `/instructor/courses/${course}/questions/${key}`} /></Card>
      <Card title="Student hint usage"><Stack gap="sm">
        <Text tone="muted">Improvement compares each linked attempt with the next scored retry after the hint. It measures association.</Text>
        {!usage.length && <Text tone="muted">There are no hint requests for this offering yet.</Text>}
        {usage.map((item) => <InfoRow key={item.question_id}
          title={<TextLink href={`${self}?hintQuestion=${item.question_id}#hint-evidence`}>{item.title}</TextLink>}
          detail={`${item.requests} requests · ${item.linked_attempts} linked attempts · ${item.improved} of ${item.compared} comparable retries improved`}>
          <Inline>
            {item.average_rating !== null && <Pill>{points(item.average_rating)}/5 across {item.reviewed_hints} reviewed hints</Pill>}
            {item.low_ratings > 0 && <Pill tone="amber">{item.low_ratings} low ratings</Pill>}
          </Inline>
        </InfoRow>)}
      </Stack></Card>
      {question !== null && <div id="hint-evidence"><Card title="Recent hint requests">
        {!evidence.length && <Text tone="muted">No requests for this question on this offering.</Text>}
        {evidence.map((event) => <InfoRow key={event.request_id}
          title={!event.handed_in ? event.title : <TextLink href={`/instructor/grading/${event.assign_id}?submission=${event.submission_id}`}>{event.title}</TextLink>}
          detail={`Level ${event.hint_level} · ${displayTimestamp(event.requested_at)}`}>
          <Pill>{event.before_attempt === null ? "No linked attempt" : `Attempt ${event.before_attempt} (${points(event.before_score)})${event.after_attempt === null ? "" : ` → Attempt ${event.after_attempt} (${points(event.after_score)})`}`}</Pill>
        </InfoRow>)}
      </Card></div>}
    </Stack>
  </>;
}

function SnapshotRows({ rows, href }: { rows: Snapshot[]; href?: (key: number) => string }) {
  if (!rows.length) return <Text tone="muted">No items in this group yet.</Text>;
  return rows.map((item) => <InfoRow key={item.id}
    title={href ? <TextLink href={href(item.id)}>{item.label}</TextLink> : item.label}
    detail={item.generated_at ? `Generated ${displayTimestamp(item.generated_at)}` : "Snapshot pending"}>
    {item.generated_at !== null && <Inline>
      <Pill>{item.average_score === null ? "Average pending" : `${points(item.average_score)}% average`}</Pill>
      <Pill tone={item.success_rate !== null && Number(item.success_rate) < 60 ? "amber" : "neutral"}>{item.success_rate === null ? "Success pending" : `${points(item.success_rate)}% success`}</Pill>
      <Pill>{item.number_of_attempts} attempts</Pill>
    </Inline>}
  </InfoRow>);
}
