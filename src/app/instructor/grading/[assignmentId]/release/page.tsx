import type { Metadata } from "next";
import { notFound } from "next/navigation";
import {
  Callout,
  CountList,
  Panel,
  RowText,
  Split,
  Stack,
  Subheading,
  Text,
} from "@/components/shared/layout";
import { SubmitButton } from "@/components/shared/submit-button";
import { Card, Flash, LinkButton, PageHeader, Pill, Row, param } from "@/components/shared/ui";
import { requireRole } from "@/lib/authz";
import { dateTime } from "@/lib/dates";
import { getReleaseView } from "@/server/grading";
import { releaseGradesAction } from "../../actions";

export const metadata: Metadata = { title: "Release grades · Schola" };

const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? "" : "s"}`;

// WF-16 · Grade release and feedback (FR-054, FR-055 · NFR-08, NFR-17).
export default async function ReleaseGradesPage({
  params,
  searchParams,
}: {
  params: Promise<{ assignmentId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { assignmentId } = await params;
  const user = await requireRole("INSTRUCTOR");
  const query = await searchParams;
  // The grades of a course the instructor does not teach do not exist for them.
  const view = await getReleaseView(user.id, assignmentId);
  if (!view) notFound();
  const { assignment, counts, feedback } = view;
  const review = `/instructor/grading/${assignment.id}`;

  return (
    <>
      <PageHeader
        title="Release grades"
        subtitle={`Nothing published without instructor approval · ${assignment.title} · ${assignment.courseCode} · ${assignment.sectionName}`}
        back={{ href: review, label: "Review corrections" }}
      />
      <Flash notice={param(query.notice)} error={param(query.error)} />

      <Split>
        <Card title="Assignment grading status">
          <Stack>
            <CountList
              items={[
                { label: "Received", count: counts.received },
                { label: "AI drafts generated", count: counts.drafted },
                { label: "Approved by instructor", count: counts.approved },
                { label: "Awaiting instructor review", count: counts.awaiting },
                { label: "Released to students", count: counts.released },
              ]}
            />
            {counts.undrafted > 0 && (
              <Callout tone="warning">
                {plural(counts.undrafted, "submission")}{" "}
                {counts.undrafted === 1 ? "has" : "have"} no draft correction yet.
              </Callout>
            )}
            {counts.awaiting > 0 ? (
              <LinkButton href={review} variant="outline">
                Review remaining {counts.awaiting}
              </LinkButton>
            ) : (
              <Text tone="muted">
                {counts.received === 0
                  ? "No student submitted this assignment."
                  : "Every submission has an approved correction."}
              </Text>
            )}
          </Stack>
        </Card>

        <Card title="Release approved grades and feedback">
          <Stack>
            <Panel tone="tint">{plural(counts.ready, "approved item")} ready</Panel>
            <Panel>
              {counts.drafts} {counts.drafts === 1 ? "draft remains" : "drafts remain"} private
            </Panel>
            {counts.released > 0 && (
              <Panel>
                {counts.released} already released
                {view.lastReleasedAt ? ` · last on ${dateTime(view.lastReleasedAt)}` : ""}
              </Panel>
            )}

            {/* FR-063 / FR-064: individual feedback goes out with the grades, once approved. */}
            <Subheading divider>Individual feedback</Subheading>
            <Panel tone="tint">{plural(feedback.ready, "approved feedback item")} ready</Panel>
            <Panel>
              {feedback.drafts} feedback {feedback.drafts === 1 ? "draft remains" : "drafts remain"}{" "}
              private
            </Panel>
            {feedback.waiting > 0 && (
              <Panel>
                {feedback.waiting} approved, waiting for{" "}
                {feedback.waiting === 1 ? "its correction" : "their corrections"} to be approved
              </Panel>
            )}
            {feedback.released > 0 && <Panel>{feedback.released} feedback already released</Panel>}
            {feedback.drafts > 0 && (
              <LinkButton href={`${review}/feedback`} variant="outline">
                Review feedback drafts
              </LinkButton>
            )}

            {view.ready.length > 0 && (
              <>
                <Subheading divider>Ready to release</Subheading>
                <Stack gap="sm" as="ul">
                  {view.ready.map((row) => (
                    <li key={row.studentName}>
                      <Row>
                        <RowText title={row.studentName} detail="Approved final score and comments" />
                        <Pill tone="green">
                          {row.finalScore} / {assignment.maxPoints}
                        </Pill>
                      </Row>
                    </li>
                  ))}
                </Stack>
              </>
            )}

            <Text tone="muted">
              No grade or student-facing feedback is released without instructor approval.
              Students see your final score, comments and approved feedback, never the AI
              draft. A released grade is final: it can no longer be reopened.
            </Text>
            <form action={releaseGradesAction}>
              <input type="hidden" name="courseId" value={assignment.courseId} />
              <input type="hidden" name="assignmentId" value={assignment.id} />
              <SubmitButton
                disabled={counts.ready === 0 && feedback.ready === 0}
                pendingLabel="Releasing…"
              >
                Release approved items
              </SubmitButton>
            </form>
          </Stack>
        </Card>
      </Split>
    </>
  );
}
