import { requireRole } from "@/lib/authz";
import { displayTimestamp, points } from "@/lib/lms";
import { studentAttemptHistory, studentProgress } from "@/server/repositories/submissions";
import { InfoRow } from "@/components/shared/lms";
import { Stack, Text, TextLink } from "@/components/shared/layout";
import { Card, PageHeader, Pill } from "@/components/shared/ui";

export default async function Progress() {
  const { id } = await requireRole("STUDENT");
  const [modules, attempts] = await Promise.all([studentProgress(id), studentAttemptHistory(id)]);
  return <>
    <PageHeader title="Learning progress" subtitle="Find chapters to revisit and review your recent attempts" />
    <Stack>
      <Card title="Study by module">
        {!modules.length && <Text tone="muted">Save a question attempt to see recommendations here.</Text>}
        {modules.map((module) => <InfoRow key={`${module.course_id}-${module.module_id}`}
          title={<TextLink href={`/student/courses/${module.course_id}${module.module_id === null ? "" : `#module-${module.module_id}`}`}>{module.code} · {module.module_title ?? "Course-wide work"}</TextLink>}
          detail={`${module.attempts} attempts · ${module.retries} retries · ${Math.round(module.seconds / 60)} min · ${module.correct} of ${module.checked} checked answers correct`}>
          <Pill tone={Number(module.average ?? 100) < 70 ? "amber" : "neutral"}>{module.average === null ? "Pending" : `${points(module.average)}% average`}</Pill>
        </InfoRow>)}
      </Card>
      <Card title="Recent attempts">
        {attempts.map((attempt) => <InfoRow key={attempt.attempt_id} title={<TextLink href={`/student/assignments?open=${attempt.assign_id}&question=${attempt.question_id}`}>{attempt.question_text}</TextLink>}
          detail={`${attempt.title} · Attempt ${attempt.attempt_number} · ${displayTimestamp(attempt.attempted_at)}`} />)}
      </Card>
    </Stack>
  </>;
}
