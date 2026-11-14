import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { AnswerBox } from "@/components/shared/answer-box";
import { SubmitButton } from "@/components/shared/submit-button";
import {
  Card,
  Flash,
  LinkButton,
  PageHeader,
  Pill,
  RatingBadge,
  param,
} from "@/components/shared/ui";
import { requireRole } from "@/lib/authz";
import { materialHref } from "@/lib/materials";
import { MAX_ANSWER_WORDS, getCheck } from "@/server/checks";
import { submitCheckAnswerAction } from "../actions";

export const metadata: Metadata = { title: "Check your understanding · Schola" };

// WF-04 · Understanding check (FR-017, FR-018).
export default async function CheckPage({
  params,
  searchParams,
}: {
  params: Promise<{ sessionId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { sessionId } = await params;
  const user = await requireRole("STUDENT");
  const query = await searchParams;
  const check = await getCheck(user.id, sessionId);
  if (!check) notFound();
  const item = check.finished ? null : check.items[check.current];
  const coursePage = `/student/courses/${check.courseId}`;

  return (
    <>
      <PageHeader
        title="Check your understanding"
        subtitle={`Explain concepts in your own words · ${check.courseTitle}`}
        back={{ href: coursePage, label: check.courseTitle }}
      />
      <Flash notice={param(query.notice)} error={param(query.error)} />

      <ul aria-label="Topics in this check" className="mb-4 flex flex-wrap gap-2">
        {check.items.map((topic, index) => (
          <li key={topic.conceptId}>
            <Pill
              tone={index === check.current ? "blue" : topic.attempt ? "green" : "neutral"}
              className="px-3 py-1"
            >
              {index === check.current ? "Topic: " : ""}
              {topic.conceptName}
              {topic.attempt && <span className="sr-only"> (answered)</span>}
            </Pill>
          </li>
        ))}
      </ul>

      <div className="grid items-start gap-4 lg:grid-cols-[1.9fr_1fr]">
        {item ? (
          <Card>
            <p className="text-sm text-muted-foreground">
              Question {check.current + 1} of {check.items.length}
              <span aria-hidden className="mx-2">
                •
              </span>
              Source:{" "}
              {item.question.material ? (
                <a
                  href={materialHref(item.question.material.id, item.question.material.page)}
                  target="_blank"
                  rel="noreferrer"
                  className="font-medium text-primary underline-offset-4 hover:underline"
                >
                  {item.question.sourceLabel}
                </a>
              ) : (
                "course notes"
              )}
            </p>
            <h2 className="mt-3 mb-5 text-lg font-bold">{item.question.prompt}</h2>
            <form action={submitCheckAnswerAction}>
              <input type="hidden" name="sessionId" value={check.id} />
              <AnswerBox
                key={item.question.id}
                name="answer"
                label="Your explanation"
                placeholder="Type your explanation here…"
                maxWords={MAX_ANSWER_WORDS}
                note="your answer remains your own"
              />
              <div className="mt-3 flex justify-end">
                <SubmitButton pendingLabel="Evaluating…">Submit answer</SubmitButton>
              </div>
            </form>
          </Card>
        ) : (
          <Card title="Check complete">
            <p className="text-sm text-muted-foreground">
              Here is how each explanation was rated, and what to look at next.
            </p>
            <ul className="mt-4 space-y-4">
              {check.items.map((topic) => (
                <li key={topic.conceptId} className="rounded-lg border p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="font-semibold">{topic.conceptName}</h3>
                    <RatingBadge value={topic.attempt?.score ?? null} />
                  </div>
                  <p className="mt-1 text-sm text-muted-foreground">{topic.question.prompt}</p>
                  <p className="mt-2 text-sm">{topic.attempt?.feedback}</p>
                  <details className="mt-2 text-sm">
                    <summary className="cursor-pointer font-semibold text-primary">
                      Your answer
                    </summary>
                    <p className="mt-1 whitespace-pre-wrap text-muted-foreground">
                      {topic.attempt?.answerText}
                    </p>
                  </details>
                </li>
              ))}
            </ul>
            <div className="mt-5 flex flex-wrap gap-2">
              <LinkButton href={coursePage}>See full overview</LinkButton>
              <LinkButton href={`${coursePage}/check`} variant="outline">
                Start another check
              </LinkButton>
            </div>
          </Card>
        )}

        <Card title="Results so far">
          <ul className="space-y-4">
            {check.items.map((topic) => (
              <li key={topic.conceptId}>
                <div className="flex items-center justify-between gap-3">
                  <span className="font-semibold">{topic.conceptName}</span>
                  {topic.attempt ? (
                    <RatingBadge value={topic.attempt.score} />
                  ) : (
                    <Pill tone="neutral">Not answered</Pill>
                  )}
                </div>
                {topic.attempt && !check.finished && (
                  <p className="mt-1 text-sm text-muted-foreground">{topic.attempt.feedback}</p>
                )}
              </li>
            ))}
          </ul>
          <div className="mt-6">
            <LinkButton href={coursePage} variant="outline" className="w-full">
              See full overview
            </LinkButton>
          </div>
        </Card>
      </div>
    </>
  );
}
