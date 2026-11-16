import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AnswerBox } from "@/components/shared/answer-box";
import { AskAi } from "@/components/shared/ask-ai";
import { AskSchola } from "@/components/shared/ask-schola";
import { Book, type BookPage } from "@/components/shared/book";
import { Inline, Stack, Text, TextLink } from "@/components/shared/layout";
import { PracticeButton } from "@/components/shared/practice-button";
import { SubmitButton } from "@/components/shared/submit-button";
import {
  Card,
  Flash,
  LinkButton,
  Meter,
  PageHeader,
  Pill,
  param,
} from "@/components/shared/ui";
import { requireRole } from "@/lib/authz";
import { materialHref } from "@/lib/materials";
import { ANSWER_WORD_LIMIT, DOWN_AFTER, MAX_TRIES, UP_AFTER } from "@/lib/practice";
import { MAX_DIFFICULTY, QUESTION_TYPE_LABEL, optionLetter } from "@/lib/questions";
import {
  getAnswerReview,
  getPractice,
  type AnswerReview,
  type PracticeQuestion,
  type PracticeView,
} from "@/server/practice";
import { tutorConversation, tutorSource } from "@/server/ai-tutor";
import {
  askAiPracticeAction,
  askScholaAction,
  endPracticeAction,
  requestHintAction,
  submitPracticeAnswerAction,
} from "../actions";

export const metadata: Metadata = { title: "Practice · Schola" };

// WF-06 · Practice with hints, guidance and source links
// (FR-012, FR-014, FR-022, FR-023, FR-024, FR-025).
export default async function PracticeSessionPage({
  params,
  searchParams,
}: {
  params: Promise<{ sessionId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { sessionId } = await params;
  const user = await requireRole("STUDENT");
  const query = await searchParams;
  const practice = await getPractice(user.id, sessionId);
  if (!practice) notFound();
  const reviewId = param(query.result);
  const review = reviewId ? await getAnswerReview(user.id, sessionId, reviewId) : null;
  const page = `/student/practice/${practice.id}`;
  const conversation = await tutorConversation(user.id, { kind: "practice", sessionId: practice.id });
  // The source shown in the side panel: the question on screen, if it has one.
  const source = review?.material ?? practice.question?.material ?? null;

  return (
    <>
      <PageHeader
        title={`Practice ${practice.concept.name}`}
        subtitle={`Targeted exercises from your professor’s notes · ${practice.courseTitle}`}
        back={{ href: "/student/practice", label: "Practice" }}
        actions={
          !practice.finished && (
            <form action={endPracticeAction}>
              <input type="hidden" name="sessionId" value={practice.id} />
              <SubmitButton variant="outline" pendingLabel="Ending…">
                End session
              </SubmitButton>
            </form>
          )
        }
      />
      <Flash notice={param(query.notice)} error={param(query.error)} />

      <Stack>
        {review ? (
          <ReviewCard review={review} finished={practice.finished} page={page} />
        ) : practice.question || practice.finished ? (
          <Card>
            <PracticeBook practice={practice} page={page} />
          </Card>
        ) : (
          <SummaryCard practice={practice} page={page} />
        )}

        <Card title="Ask Schola">
          <p className="-mt-2 mb-4 text-sm text-muted-foreground">
            Guides learning; does not write graded work.
          </p>
          {practice.question && !review ? (
            <AskSchola action={askScholaAction} fields={{ sessionId: practice.id }} />
          ) : (
            <p className="text-sm text-muted-foreground">
              Guidance is available while a question is open.
            </p>
          )}

          <h3 className="mt-6 mb-2 font-heading text-base">Your mastery • {practice.concept.name}</h3>
          <Meter value={practice.mastery} label={`Mastery of ${practice.concept.name}`} />
          <p className="num mt-1.5 text-xs text-muted-foreground">
            {practice.mastery === null ? "Not rated yet" : `${practice.mastery} / 100`}
          </p>

          {source && (
            <a
              href={materialHref(source.id, source.page)}
              target="_blank"
              rel="noreferrer"
              className="mt-6 flex h-10 w-full items-center rounded-lg border bg-card px-4 text-sm font-semibold text-primary transition outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-primary/30"
            >
              Open source slide
              <span className="sr-only"> (opens the course material in a new tab)</span>
            </a>
          )}
        </Card>

        <Card title="Ask AI">
          <AskAi
            action={askAiPracticeAction}
            fields={{ sessionId: practice.id }}
            initial={conversation.map(({ id, role, content }) => ({ id, role, content }))}
            graded={false}
            live={tutorSource() === "groq"}
          />
        </Card>
      </Stack>
    </>
  );
}

/**
 * The session as a book: one page per question answered so far, then the
 * open question (the next one is chosen from this answer, so it does not
 * exist yet); when the session is over, the summary is the last page.
 */
function PracticeBook({ practice, page }: { practice: PracticeView; page: string }) {
  const correct = practice.history.filter((item) => item.isCorrect).length;
  const answered: BookPage[] = practice.history.map((item, index) => ({
    id: item.attemptId,
    label: `Question ${index + 1}`,
    unfinished: false,
    meta: (
      <Pill tone={item.isCorrect ? "green" : "amber"}>
        {item.isCorrect ? (item.tries === 1 ? "Correct" : "Correct on try 2") : "Not correct"}
      </Pill>
    ),
    content: (
      <Stack gap="sm">
        <Text strong preserve>
          {item.prompt}
        </Text>
        <Text tone="muted">
          {item.hintsUsed} hint{item.hintsUsed === 1 ? "" : "s"} used
        </Text>
        <TextLink href={`${page}?result=${item.attemptId}`}>
          Explanation<span className="sr-only"> for question {index + 1}</span>
        </TextLink>
      </Stack>
    ),
  }));
  const open: BookPage[] = practice.question
    ? [
        {
          id: `open-${practice.question.id}`,
          label: `Question ${practice.number}`,
          unfinished: true,
          meta: (
            <Pill>
              Difficulty {practice.question.difficulty}/{MAX_DIFFICULTY}
            </Pill>
          ),
          content: <QuestionPage practice={practice} question={practice.question} />,
        },
      ]
    : [];
  return (
    <Book
      cover={{
        eyebrow: practice.courseTitle,
        title: `Practice ${practice.concept.name}`,
        details: [
          { label: "Answered", value: String(practice.history.length) },
          { label: "Correct", value: String(correct) },
          { label: "Level", value: `${practice.level} of ${MAX_DIFFICULTY}` },
        ],
        note: "One question per page. The next question adapts to your answer.",
      }}
      initialPage={practice.history.length + 1}
      end={
        practice.finished
          ? { title: "Practice complete", note: <SummaryNote practice={practice} /> }
          : undefined
      }
      pages={[...answered, ...open]}
    />
  );
}

/** The end page of a finished session: totals and what to do next. */
function SummaryNote({ practice }: { practice: PracticeView }) {
  const correct = practice.history.filter((item) => item.isCorrect).length;
  const hints = practice.history.reduce((sum, item) => sum + item.hintsUsed, 0);
  return (
    <Stack gap="sm">
      <Text tone="muted">
        {practice.history.length === 0
          ? "This session was ended before a question was answered."
          : `${correct} of ${practice.history.length} question${practice.history.length === 1 ? "" : "s"} correct · ${hints} hint${hints === 1 ? "" : "s"} used`}
      </Text>
      <Inline>
        <PracticeButton
          courseId={practice.courseId}
          conceptId={practice.concept.id}
          label="Practice this topic again"
          variant="default"
        />
        <LinkButton href={`/student/courses/${practice.courseId}`} variant="outline">
          Course overview
        </LinkButton>
      </Inline>
    </Stack>
  );
}

function SourceLink({
  label,
  material,
}: {
  label: string | null;
  material: { id: string; page: number } | null;
}) {
  if (!material || !label) return <>course notes</>;
  return (
    <a
      href={materialHref(material.id, material.page)}
      target="_blank"
      rel="noreferrer"
      className="font-medium text-primary underline-offset-4 hover:underline"
    >
      {label}
    </a>
  );
}

/** The open question, on its page of the book. */
function QuestionPage({ practice, question }: { practice: PracticeView; question: PracticeQuestion }) {
  const retry = question.tries > 0;
  return (
    <div>
      <p className="flex flex-wrap items-center gap-x-2 gap-y-1.5 text-sm text-muted-foreground">
        <span className="num">
          Question {practice.number} / {practice.total}
        </span>
        <span aria-hidden>•</span>
        <span>
          <span className="sr-only">Source: </span>
          <SourceLink label={question.sourceLabel} material={question.material} />
        </span>
        <span aria-hidden>•</span>
        <span>{QUESTION_TYPE_LABEL[question.type]}</span>
      </p>
      <p className="mt-2 text-xs text-muted-foreground">
        The difficulty adapts to your answers: up after {UP_AFTER} correct in a row, down after{" "}
        {DOWN_AFTER} incorrect in a row. You are at level {practice.level} of {MAX_DIFFICULTY}.
      </p>
      <p className="mt-4 mb-5 font-heading text-xl leading-snug whitespace-pre-wrap">{question.prompt}</p>

      {retry && question.lastFeedback && (
        <div
          role="status"
          className="mb-4 rounded-lg border border-warn-line bg-warn-soft px-4 py-3 text-sm text-warn-ink"
        >
          <p className="font-semibold">
            Try again: {MAX_TRIES - question.tries} more{" "}
            {MAX_TRIES - question.tries === 1 ? "try" : "tries"}
          </p>
          <p className="mt-1">{question.lastFeedback}</p>
        </div>
      )}

      <form action={submitPracticeAnswerAction}>
        <input type="hidden" name="sessionId" value={practice.id} />
        <input type="hidden" name="questionId" value={question.id} />
        {question.type === "MCQ" ? (
          <fieldset>
            <legend className="sr-only">Choose one answer</legend>
            <ul className="space-y-2">
              {question.options.map((option, index) => (
                <li key={option.id}>
                  <label className="flex cursor-pointer items-start gap-3 rounded-lg border border-input bg-card px-3.5 py-3 text-sm transition hover:border-primary/40 has-checked:border-primary has-checked:bg-primary/5 has-focus-visible:ring-3 has-focus-visible:ring-primary/30">
                    <input
                      type="radio"
                      name="optionId"
                      value={option.id}
                      required
                      className="mt-0.5 size-4 accent-primary"
                    />
                    <span>
                      <span className="font-semibold">{optionLetter(index)}.</span> {option.text}
                    </span>
                  </label>
                </li>
              ))}
            </ul>
          </fieldset>
        ) : (
          <AnswerBox
            key={`${question.id}-${question.tries}`}
            name="answer"
            label="Your answer"
            placeholder={
              question.type === "CODE" ? "Write your code here…" : "Enter your answer or explanation…"
            }
            maxWords={ANSWER_WORD_LIMIT[question.type]}
            rows={question.type === "SHORT" ? 4 : 9}
            mono={question.type === "CODE"}
            defaultValue={retry ? (question.lastAnswer ?? "") : ""}
          />
        )}

        {/* Submit comes first in the page source so that pressing Enter submits
            the answer; it is shown on the right, as in the wireframe. */}
        <div className="mt-4 flex flex-row-reverse flex-wrap items-center justify-between gap-3">
          <SubmitButton formAction={submitPracticeAnswerAction} pendingLabel="Checking…" className="min-w-36">
            Submit
          </SubmitButton>
          <SubmitButton
            formAction={requestHintAction}
            formNoValidate
            variant="outline"
            pendingLabel="Getting hint…"
            disabled={question.hintsLeft === 0}
            className="min-w-36"
          >
            {question.hintsLeft === 0
              ? question.hints.length === 0
                ? "No hints for this question"
                : "No more hints"
              : "Request hint"}
          </SubmitButton>
        </div>
      </form>

      {question.hints.length > 0 && (
        <ul aria-label="Hints you asked for" aria-live="polite" className="mt-4 space-y-2">
          {question.hints.map((hint, index) => (
            <li
              key={index}
              className="rounded-lg border border-primary/15 bg-primary/5 px-4 py-3 text-sm"
            >
              <span className="font-semibold">
                Hint{question.hints.length > 1 ? ` ${index + 1}` : ""}:
              </span>{" "}
              {hint}
            </li>
          ))}
        </ul>
      )}
      <p className="mt-3 text-xs text-muted-foreground">
        Hints are approved by your instructor and never contain the answer.
      </p>
    </div>
  );
}

function ReviewCard({
  review,
  finished,
  page,
}: {
  review: AnswerReview;
  finished: boolean;
  page: string;
}) {
  return (
    <Card>
      <div className="flex flex-wrap items-center gap-3">
        <Pill tone={review.isCorrect ? "green" : "amber"} className="px-3 py-1">
          {review.isCorrect ? "Correct" : "Not quite"}
        </Pill>
        <p className="text-sm text-muted-foreground">
          Source: <SourceLink label={review.sourceLabel} material={review.material} />
        </p>
      </div>
      <h2 className="mt-4 font-heading text-xl leading-snug whitespace-pre-wrap">{review.prompt}</h2>

      <dl className="mt-4 space-y-4 text-sm">
        <div>
          <dt className="font-semibold">Your answer</dt>
          <dd
            className={
              review.type === "CODE"
                ? "mt-1 font-mono whitespace-pre-wrap text-muted-foreground"
                : "mt-1 whitespace-pre-wrap text-muted-foreground"
            }
          >
            {review.answerText}
          </dd>
        </div>
        <div>
          <dt className="font-semibold">Feedback</dt>
          <dd className="mt-1">{review.feedback}</dd>
        </div>
        {review.correctOption && !review.isCorrect && (
          <div>
            <dt className="font-semibold">Correct option</dt>
            <dd className="mt-1">{review.correctOption}</dd>
          </div>
        )}
        {review.explanation && (
          <div className="rounded-lg border border-primary/15 bg-primary/5 px-4 py-3">
            <dt className="font-semibold">Explanation</dt>
            <dd className="mt-1 whitespace-pre-wrap">{review.explanation}</dd>
          </div>
        )}
        {review.levelChange && (
          <div>
            <dt className="font-semibold">Difficulty</dt>
            <dd className="mt-1">
              {review.levelChange === "UP"
                ? `Going up a level: ${UP_AFTER} correct answers in a row.`
                : `Going down a level: ${DOWN_AFTER} incorrect answers in a row.`}
            </dd>
          </div>
        )}
        {review.hints.length > 0 && (
          <div>
            <dt className="font-semibold">Hints you used</dt>
            <dd className="mt-1 text-muted-foreground">
              <ul className="list-disc space-y-1 pl-5">
                {review.hints.map((hint, index) => (
                  <li key={index}>{hint}</li>
                ))}
              </ul>
            </dd>
          </div>
        )}
      </dl>

      <div className="mt-5 flex justify-end">
        <LinkButton href={page} className="min-w-36">
          {finished ? "See summary" : "Next question"}
        </LinkButton>
      </div>
    </Card>
  );
}

function SummaryCard({ practice, page }: { practice: PracticeView; page: string }) {
  const correct = practice.history.filter((item) => item.isCorrect).length;
  const hints = practice.history.reduce((sum, item) => sum + item.hintsUsed, 0);
  return (
    <Card title="Practice complete">
      {practice.history.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          This session was ended before a question was answered.
        </p>
      ) : (
        <>
          <p className="num text-sm text-muted-foreground">
            {correct} of {practice.history.length} question
            {practice.history.length === 1 ? "" : "s"} correct · {hints} hint
            {hints === 1 ? "" : "s"} used
          </p>
          <ol className="mt-4">
            {practice.history.map((item, index) => (
              <li
                key={item.questionId}
                className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5 border-b border-border/80 px-1 py-3 text-sm last:border-b-0"
              >
                <span className="min-w-0 flex-1">
                  <span className="num text-muted-foreground">{index + 1}. </span>
                  {item.prompt}
                </span>
                <span className="flex items-center gap-3">
                  <Pill tone={item.isCorrect ? "green" : "amber"}>
                    {item.isCorrect
                      ? item.tries === 1
                        ? "Correct"
                        : "Correct on try 2"
                      : "Not correct"}
                  </Pill>
                  <Link
                    href={`${page}?result=${item.attemptId}`}
                    className="font-semibold text-primary underline-offset-4 hover:underline"
                  >
                    Explanation
                    <span className="sr-only"> for question {index + 1}</span>
                  </Link>
                </span>
              </li>
            ))}
          </ol>
        </>
      )}
      <div className="mt-5 flex flex-wrap gap-2">
        <PracticeButton
          courseId={practice.courseId}
          conceptId={practice.concept.id}
          label="Practice this topic again"
          variant="default"
        />
        <LinkButton href={`/student/courses/${practice.courseId}`} variant="outline">
          Course overview
        </LinkButton>
      </div>
    </Card>
  );
}
