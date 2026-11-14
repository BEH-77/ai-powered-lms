import type { Metadata } from "next";
import { RowText, Stack, Text } from "@/components/shared/layout";
import { Card, EmptyState, PageHeader, Pill, RowLink, type PillTone } from "@/components/shared/ui";
import { requireRole } from "@/lib/authz";
import { dateTime, shortDate } from "@/lib/dates";
import { gradingOverview, type GradingRow } from "@/server/grading";
import { getInstructorCourses } from "@/server/instructor-courses";

export const metadata: Metadata = { title: "Grade review · Schola" };

function progress(row: GradingRow): { label: string; tone: PillTone } {
  if (!row.closed) return { label: "Open", tone: "neutral" };
  if (row.submitted === 0) return { label: "No submissions", tone: "neutral" };
  if (row.released === row.submitted) return { label: "All released", tone: "blue" };
  if (row.approved === row.submitted) {
    return { label: `All approved · ${row.approved - row.released} to release`, tone: "green" };
  }
  if (row.corrected === 0) return { label: "Not drafted yet", tone: "amber" };
  return { label: `${row.approved} of ${row.submitted} approved`, tone: "amber" };
}

// Grade review: the assignments whose corrections wait for the instructor (WF-15).
export default async function GradingPage() {
  const user = await requireRole("INSTRUCTOR");
  // Only the instructor's own courses (NFR-08).
  const courses = await getInstructorCourses(user.id);
  const rows = await gradingOverview(courses.map((course) => course.id));

  return (
    <>
      <PageHeader title="Grade review" subtitle="Evidence-backed grading, instructor-controlled" />
      <Card title="Assignments">
        <Stack>
          <Text tone="muted">
            After the deadline Schola drafts a correction for every submission from your approved
            rubric. Nothing reaches a student until you approve and release it.
          </Text>
          {rows.length === 0 ? (
            <EmptyState title="Nothing to review yet">
              Published assignments appear here; their corrections can be drafted once the
              deadline has passed.
            </EmptyState>
          ) : (
            <Stack gap="sm" as="ul">
              {rows.map((row) => {
                const state = progress(row);
                return (
                  <li key={row.id}>
                    <RowLink href={`/instructor/grading/${row.id}`}>
                      <RowText
                        title={row.title}
                        detail={`${row.courseCode} · ${row.sectionName} · ${
                          row.closed
                            ? `closed ${shortDate(row.dueAt)}`
                            : `open until ${dateTime(row.dueAt)}`
                        } · ${row.submitted} submitted${
                          row.rubricApproved ? "" : " · rubric not approved"
                        }${
                          row.feedbackDrafts > 0
                            ? ` · ${row.feedbackDrafts} feedback draft${row.feedbackDrafts === 1 ? "" : "s"}`
                            : ""
                        }`}
                      />
                      <Pill tone={state.tone}>{state.label}</Pill>
                    </RowLink>
                  </li>
                );
              })}
            </Stack>
          )}
        </Stack>
      </Card>
    </>
  );
}
