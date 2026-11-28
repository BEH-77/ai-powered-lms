import { requireRole } from "@/lib/authz";
import { displayTimestamp, points, validId } from "@/lib/lms";
import { studentAttemptHistory, studentProgress } from "@/server/repositories/submissions";
import { learnerSnapshots } from "@/server/repositories/analytics";
import { listCourses } from "@/server/repositories/courses";
import { SnapshotRows } from "@/components/shared/snapshot-rows";
import { Button } from "@/components/ui/button";
import { InfoRow, Picker, type PageQuery } from "@/components/shared/lms";
import { Inline, Stack, Text, TextLink } from "@/components/shared/layout";
import { Card, PageHeader, Pill, param } from "@/components/shared/ui";

export default async function Progress({ searchParams }: { searchParams: PageQuery }) {
  const { id } = await requireRole("STUDENT");
  const [modules, attempts, offerings, query] = await Promise.all([
    studentProgress(id), studentAttemptHistory(id), listCourses(id, "student"), searchParams,
  ]);
  const courses = offerings.filter((course) => course.enrollment_status === "Enrolled");
  const selected = courses.find((course) => course.course_id === validId(param(query.course)));
  const history = selected ? await Promise.all(
    (["course", "assignment", "module", "question"] as const).map((level) => learnerSnapshots(id, selected.course_id, level)),
  ) : null;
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
      <Card title="Historical class snapshots">
        <Stack gap="sm">
          {courses.length ? <form action="/student/progress"><Inline>
            <Picker name="course" label="Enrolled offering" defaultValue={selected?.course_id ?? ""} required>
              <option value="" disabled>Choose an offering</option>
              {courses.map((course) => <option key={course.course_id} value={course.course_id}>{course.code} · {course.title} · {course.section}</option>)}
            </Picker>
            <Button type="submit">View snapshots</Button>
          </Inline></form> : <Text tone="muted">Enroll in a course to view its class snapshots.</Text>}
          {history && !history[0].length && <Text tone="muted">Class snapshots are shown for offerings with at least five enrolled students.</Text>}
          {query.course && !selected && <Text tone="muted">Choose one of your enrolled offerings.</Text>}
        </Stack>
      </Card>
      {history && history[0].length > 0 && (["Course", "Assignment", "Module", "Question"] as const).map((label, index) =>
        <Card title={`${label} snapshots · ${selected?.code}`} key={label}>
          <SnapshotRows rows={history[index]} />
        </Card>)}
      <Card title="Recent attempts">
        {attempts.map((attempt) => <InfoRow key={attempt.attempt_id} title={<TextLink href={`/student/assignments?open=${attempt.assign_id}&question=${attempt.question_id}`}>{attempt.question_text}</TextLink>}
          detail={`${attempt.title} · Attempt ${attempt.attempt_number} · ${displayTimestamp(attempt.attempted_at)}`} />)}
      </Card>
    </Stack>
  </>;
}
