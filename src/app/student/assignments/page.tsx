import type { Metadata } from "next";
import type { ReactNode } from "react";
import { AnswerBox } from "@/components/shared/answer-box";
import { AnswerText } from "@/components/shared/answer-text";
import { AskAi } from "@/components/shared/ask-ai";
import { AskSchola } from "@/components/shared/ask-schola";
import {
  Callout,
  DetailList,
  ExternalLink,
  Inline,
  Panel,
  RowText,
  Split,
  Stack,
  Subheading,
  Text,
} from "@/components/shared/layout";
import { SubmitButton } from "@/components/shared/submit-button";
import {
  Card,
  EmptyState,
  Flash,
  LinkButton,
  PageHeader,
  Pill,
  RowLink,
  param,
  type PillTone,
} from "@/components/shared/ui";
import { QUESTION_TYPE_LABEL } from "@/lib/assignments";
import { requireRole } from "@/lib/authz";
import { dateTime, dueLabel, inDays, shortDate } from "@/lib/dates";
import { displayTitle, materialHref } from "@/lib/materials";
import {
  MAX_ANSWER_WORDS,
  STUDENT_STATE_LABEL,
  type StudentAssignmentState,
} from "@/lib/submissions";
import { releasedAssessmentsFor } from "@/server/assessments";
import { getStudentCourses } from "@/server/student-courses";
import {
  getStudentAssignment,
  studentAssignments,
  type StudentAssignment,
} from "@/server/submissions";
import { Book } from "@/components/shared/book";
import { assignmentTutorOpen, tutorConversation, tutorSource } from "@/server/ai-tutor";
import {
  askAiAssignmentAction,
  askAssignmentHelpAction,
  autosaveDraftAction,
  requestAssignmentHintAction,
  saveDraftAction,
  submitAssignmentAction,
} from "./actions";

export const metadata: Metadata = { title: "Assignments · Schola" };

const STATE_TONE: Record<StudentAssignmentState, PillTone> = {
  ACTIVE: "blue",
  SUBMITTED: "green",
  CLOSED: "neutral",
  GRADED: "green",
  MISSED: "amber",
};

const ANSWER_ROWS = { WRITTEN: 12, SHORT: 4, CODE: 10 } as const;
const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? "" : "s"}`;

// WF-18 · Student assignments and submission (FR-048, FR-062; FR-022 and
// FR-024 on graded work · NFR-07).
export default async function StudentAssignmentsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await requireRole("STUDENT");
  const query = await searchParams;
  const now = new Date();
  const [rows, { courses, upcoming }, released] = await Promise.all([
    studentAssignments(user.id, now),
    getStudentCourses(user.id, now),
    releasedAssessmentsFor(user.id),
  ]);
  // One assignment is opened from the book (?open=); only the student's own
  // published assignments can be opened (NFR-07).
  const asked = param(query.open);
  const selected = asked ? await getStudentAssignment(user.id, asked, now) : null;
  const initialPage = Number(param(query.page) ?? 0) || 0;
  // "Ask AI" only when the instructor turned it on and the assignment is open.
  const tutor =
    selected && (await assignmentTutorOpen(user.id, selected.id, now))
      ? await tutorConversation(user.id, { kind: "assignment", assignmentId: selected.id, questionId: "" })
      : null;
  const codeOf = new Map(courses.map((course) => [course.courseId, course.courseCode]));
  const quizzes = upcoming.filter((item) => item.kind === "ASSESSMENT");

  if (asked) {
    return (
      <>
        <PageHeader
          title="Course assignments"
          subtitle="Prepare and submit original work"
          back={{ href: "/student/assignments", label: "All assignments" }}
        />
        <Flash notice={param(query.notice)} error={param(query.error)} />
        {selected ? (
          <Stack>
            <AssignmentCard assignment={selected} now={now} initialPage={initialPage} />
            {/* Design v3: the two kinds of help side by side on wide screens. */}
            <HelpBand both={Boolean(tutor) && selected.open}>
            {tutor && (
              <Card title="Ask AI">
                <AskAi
                  action={askAiAssignmentAction}
                  fields={{ assignmentId: selected.id }}
                  initial={tutor.map(({ id, role, content }) => ({ id, role, content }))}
                  graded
                  questions={selected.questions.map((q, i) => ({ id: q.id, label: `Question ${i + 1}` }))}
                  live={tutorSource() === "groq"}
                />
              </Card>
            )}
            {selected.open && (
              <Card title="Ask Schola">
                <Stack gap="sm">
                  <Text tone="muted">
                    This is graded work. Schola points you to where to look; it does not write or
                    solve any part of it.
                  </Text>
                  <AskSchola action={askAssignmentHelpAction} fields={{ assignmentId: selected.id }} />
                </Stack>
              </Card>
            )}
            </HelpBand>
          </Stack>
        ) : (
          <Card>
            <EmptyState title="Assignment not available">
              That assignment is not published for one of your sections.
            </EmptyState>
          </Card>
        )}
      </>
    );
  }

  const openCount = rows.filter((row) => row.dueAt > now).length;
  const gradedCount = rows.filter((row) => row.score !== null).length;

  return (
    <>
      <PageHeader title="Course assignments" subtitle="Prepare and submit original work" />
      <Flash notice={param(query.notice)} error={param(query.error)} />

      <Stack>
        <Card title="Your assignments">
          {rows.length === 0 ? (
            <EmptyState title="No assignments yet">
              Assignments appear here when your instructors publish them.
            </EmptyState>
          ) : (
            // One assignment per page; open one to read it and start it.
            <Book
              cover={{
                eyebrow: [...new Set(rows.map((row) => row.courseCode))].join(" · "),
                title: "Your assignments",
                details: [
                  { label: "Assignments", value: String(rows.length) },
                  { label: "Open", value: String(openCount) },
                  { label: "Graded", value: String(gradedCount) },
                ],
                note: "Turn the page with the arrow keys, the buttons below, or by dragging a page corner.",
              }}
              initialPage={initialPage}
              pages={rows.map((row) => ({
                id: row.id,
                label: row.title,
                meta: <Pill tone={STATE_TONE[row.state]}>{STUDENT_STATE_LABEL[row.state]}</Pill>,
                unfinished: row.state === "ACTIVE",
                content: (
                  <Stack>
                    <DetailList
                      items={[
                        { label: "Course", value: row.courseCode },
                        row.dueAt > now
                          ? { label: "Due", value: `${dateTime(row.dueAt)} (${inDays(row.dueAt, now)})` }
                          : { label: "Closed", value: shortDate(row.dueAt) },
                        { label: "Status", value: STUDENT_STATE_LABEL[row.state] },
                        ...(row.score === null
                          ? []
                          : [{ label: "Score", value: `${row.score} / ${row.points}` }]),
                        ...(row.hasDraft ? [{ label: "Draft", value: "saved, not submitted" }] : []),
                      ]}
                    />
                    <Inline>
                      <LinkButton href={`/student/assignments?open=${row.id}`}>
                        {row.dueAt > now ? "Open assignment" : "See your work"}
                      </LinkButton>
                    </Inline>
                  </Stack>
                ),
              }))}
            />
          )}
        </Card>

        {(quizzes.length > 0 || released.length > 0) && (
          <Card title="Quizzes and exams">
            <Stack gap="sm" as="ul">
                  {quizzes.map((quiz) => (
                    <li key={quiz.id}>
                      <RowLink href={quiz.href}>
                        <RowText
                          title={quiz.title}
                          detail={`${codeOf.get(quiz.courseId) ?? ""} · ${dueLabel(quiz.at, now)}`}
                        />
                        <Pill tone="neutral">Upcoming</Pill>
                      </RowLink>
                    </li>
                  ))}
                  {released.map((result) => (
                    <li key={result.id}>
                      <RowLink href={`/student/assessments/${result.id}`}>
                        <RowText
                          title={result.title}
                          detail={`${codeOf.get(result.courseId) ?? ""} · graded`}
                        />
                        <Pill tone="green">Released</Pill>
                      </RowLink>
                    </li>
                  ))}
            </Stack>
          </Card>
        )}
      </Stack>
    </>
  );
}

/** One assignment: what to do, by when, with which resources — and the student's own answers. */
function AssignmentCard({
  assignment,
  now,
  initialPage,
}: {
  assignment: StudentAssignment;
  now: Date;
  /** Page of the answer book to open on, kept across form posts. */
  initialPage: number;
}) {
  return (
    <Card
      title={assignment.open ? `${assignment.title} • submit original work` : assignment.title}
      action={
        <Pill tone={STATE_TONE[assignment.state]}>{STUDENT_STATE_LABEL[assignment.state]}</Pill>
      }
    >
      <Stack>
        <DetailList
          items={[
            { label: "Course", value: `${assignment.courseCode} · ${assignment.courseTitle}` },
            {
              label: assignment.open ? "Due" : "Closed",
              value: assignment.open
                ? `${dateTime(assignment.dueAt)} (${inDays(assignment.dueAt, now)})`
                : dateTime(assignment.dueAt),
            },
            {
              label: "Worth",
              value: `${plural(assignment.questions.length, "question")}, ${plural(assignment.points, "point")}`,
            },
          ]}
        />

        {assignment.instructions && (
          <>
            <Subheading divider>Instructions</Subheading>
            <Text preserve>{assignment.instructions}</Text>
          </>
        )}

        <Subheading divider>Course resources</Subheading>
        {assignment.materials.length === 0 ? (
          <Text tone="muted">Your instructor did not link a resource to this assignment.</Text>
        ) : (
          <Inline as="ul">
            {assignment.materials.map((material) => (
              <li key={material.id}>
                <ExternalLink href={materialHref(material.id)}>
                  {displayTitle(material.fileName)}
                </ExternalLink>
              </li>
            ))}
          </Inline>
        )}
        {assignment.concepts.length > 0 && (
          <Text tone="muted" size="xs">
            Concepts: {assignment.concepts.join(", ")}
          </Text>
        )}

        <Subheading divider>{assignment.open ? "Your answers" : "What you handed in"}</Subheading>
        {assignment.open ? (
          <OpenForm assignment={assignment} now={now} initialPage={initialPage} />
        ) : (
          <ClosedAnswers assignment={assignment} />
        )}
      </Stack>
    </Card>
  );
}

function QuestionHeader({
  assignment,
  index,
}: {
  assignment: StudentAssignment;
  index: number;
}) {
  const question = assignment.questions[index];
  return (
    <Inline>
      <Pill tone="neutral">{QUESTION_TYPE_LABEL[question.type]}</Pill>
      <Pill>{plural(question.maxPoints, "point")}</Pill>
    </Inline>
  );
}

/**
 * FR-048: the answers can be saved and submitted until the deadline. The
 * questions are the pages of a book; every page stays in this form, and the
 * answers are also saved as a draft whenever a page is turned.
 */
function OpenForm({
  assignment,
  now,
  initialPage,
}: {
  assignment: StudentAssignment;
  now: Date;
  initialPage: number;
}) {
  return (
    // Keyed on the last save, so the boxes show what is stored.
    <form action={saveDraftAction} key={assignment.savedAt?.getTime() ?? "new"}>
      <input type="hidden" name="assignmentId" value={assignment.id} />
      <Stack>
        <Book
          cover={{
            eyebrow: `${assignment.courseCode} · ${assignment.courseTitle}`,
            title: assignment.title,
            details: [
              { label: "Due", value: `${dateTime(assignment.dueAt)} (${inDays(assignment.dueAt, now)})` },
              { label: "Questions", value: plural(assignment.questions.length, "question") },
              { label: "Worth", value: plural(assignment.points, "point") },
            ],
            note: "One question per page. Your answers are saved as a draft whenever you turn the page.",
          }}
          initialPage={initialPage}
          autosave={autosaveDraftAction}
          ribbonFollowsAnswer
          end={{
            title: "End of the questions",
            note: (
              <Text tone="muted">
                Save a draft or submit your answers with the buttons below the book.
              </Text>
            ),
          }}
          pages={assignment.questions.map((question, index) => ({
            id: question.id,
            label: `Question ${index + 1}`,
            unfinished: question.answer.trim() === "",
            meta: <QuestionHeader assignment={assignment} index={index} />,
            content: (
              <Stack gap="sm">
                <input type="hidden" name="questionId" value={question.id} />
                <Text preserve strong>
                  {question.prompt}
                </Text>
                {question.hints.map((hint, hintIndex) => (
                  <Callout key={hintIndex}>
                    Hint {hintIndex + 1} from your instructor: {hint}
                  </Callout>
                ))}
                <AnswerBox
                  name={`answer-${question.id}`}
                  label={`Your answer to question ${index + 1}`}
                  placeholder={
                    question.type === "CODE"
                      ? "Write your own code and explanation…"
                      : "Write your own answer…"
                  }
                  maxWords={MAX_ANSWER_WORDS}
                  rows={ANSWER_ROWS[question.type]}
                  mono={question.type === "CODE"}
                  defaultValue={question.answer}
                  required={false}
                />
                {/* FR-022: only hints the instructor approved, one at a time. */}
                <SubmitButton
                  variant="outline"
                  formAction={requestAssignmentHintAction.bind(null, question.id)}
                  formNoValidate
                  disabled={question.hintsLeft === 0}
                  pendingLabel="Getting a hint…"
                >
                  {question.hintsLeft > 0
                    ? "Ask for a guiding hint"
                    : question.hints.length > 0
                      ? "No more hints for this question"
                      : "No approved hint for this question"}
                </SubmitButton>
              </Stack>
            ),
          }))}
        />

        <Text tone="muted" size="xs">
          {assignment.submittedAt
            ? `Submitted ${dateTime(assignment.submittedAt)}. Changes you save before the deadline replace it.`
            : assignment.savedAt
              ? `Draft saved ${dateTime(assignment.savedAt)}. It is not submitted yet.`
              : "Nothing saved yet."}{" "}
          Hand in your own work: hints and guidance are there to help you think, not to write it.
        </Text>
        <Inline justify="between">
          <SubmitButton
            variant="outline"
            formAction={saveDraftAction}
            formNoValidate
            pendingLabel="Saving…"
          >
            Save draft
          </SubmitButton>
          <SubmitButton formAction={submitAssignmentAction} pendingLabel="Submitting…">
            {assignment.submittedAt ? "Submit again" : "Submit assignment"}
          </SubmitButton>
        </Inline>
      </Stack>
    </form>
  );
}

/**
 * After the deadline: the student's own answers, read-only. The grade and the
 * instructor's comments appear once they are approved and released (FR-054, FR-055).
 */
function ClosedAnswers({ assignment }: { assignment: StudentAssignment }) {
  return (
    <Stack>
      {assignment.grade ? (
        <Callout tone="ok">
          <Text tone="inherit" strong>
            Your grade: {assignment.grade.score} / {assignment.points}
          </Text>
          <p>
            Reviewed and released by your instructor on {dateTime(assignment.grade.releasedAt)}.
          </p>
        </Callout>
      ) : assignment.submittedAt ? (
        <Callout tone="ok">
          Submitted {dateTime(assignment.submittedAt)}. Your grade and feedback appear here once
          your instructor has reviewed and released them.
        </Callout>
      ) : (
        <Callout tone="warning">
          The deadline passed on {dateTime(assignment.dueAt)} and nothing was submitted.
          {assignment.savedAt ? " Your saved draft was not handed in." : ""}
        </Callout>
      )}
      {assignment.questions.map((question, index) => (
        <Panel
          key={question.id}
          title={`Question ${index + 1}`}
          action={
            <Inline>
              <QuestionHeader assignment={assignment} index={index} />
              {question.grade && (
                <Pill tone="green">
                  Score: {question.grade.points} / {question.maxPoints}
                </Pill>
              )}
            </Inline>
          }
        >
          <Stack gap="sm">
            <Text preserve strong>
              {question.prompt}
            </Text>
            {question.grade?.feedback ? (
              // FR-063: the passage the released feedback is about, marked in the answer.
              <AnswerText
                text={question.answer}
                excerpt={question.grade.feedback.passage}
                code={question.type === "CODE"}
              />
            ) : question.answer ? (
              <Text preserve>{question.answer}</Text>
            ) : (
              <Text tone="muted">No answer.</Text>
            )}
            {question.grade?.feedback && (
              <Callout>
                <Text strong>About the marked passage</Text>
                <Text preserve>{question.grade.feedback.text}</Text>
              </Callout>
            )}
            {question.grade?.comment && (
              <Callout>
                <Text strong>Feedback from your instructor</Text>
                <Text preserve>{question.grade.comment}</Text>
              </Callout>
            )}
          </Stack>
        </Panel>
      ))}
    </Stack>
  );
}

/** Ask AI and Ask Schola: side by side on wide screens when both are offered. */
function HelpBand({ both, children }: { both: boolean; children: ReactNode }) {
  return both ? <Split ratio="even">{children}</Split> : <>{children}</>;
}
