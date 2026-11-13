import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { AnswerBox } from "@/components/shared/answer-box";
import { Book } from "@/components/shared/book";
import { ExternalLink, Inline, Stack, Text } from "@/components/shared/layout";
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

// WF-04 · Understanding check (FR-017, FR-018). One question per page of a
// book; the questions are answered in order, so the page of the current
// question holds the answer form and the later ones open after it.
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
  const coursePage = `/student/courses/${check.courseId}`;
  const answered = check.items.filter((topic) => topic.attempt).length;

  return (
    <>
      <PageHeader
        title="Check your understanding"
        subtitle={`Explain concepts in your own words · ${check.courseTitle}`}
        back={{ href: coursePage, label: check.courseTitle }}
      />
      <Flash notice={param(query.notice)} error={param(query.error)} />

      <Stack>
        <Inline as="ul">
          {check.items.map((topic, index) => (
            <li key={topic.conceptId}>
              <Pill tone={index === check.current && !check.finished ? "blue" : topic.attempt ? "green" : "neutral"}>
                {index === check.current && !check.finished ? "Topic: " : ""}
                {topic.conceptName}
                {topic.attempt && <span className="sr-only"> (answered)</span>}
              </Pill>
            </li>
          ))}
        </Inline>

        <Card>
          <Book
            cover={{
              eyebrow: check.courseTitle,
              title: "Check your understanding",
              details: [
                { label: "Topics", value: String(check.items.length) },
                { label: "Answered", value: `${answered} of ${check.items.length}` },
              ],
              note: "One question per page, answered in order. Your answer remains your own.",
            }}
            initialPage={check.finished ? check.items.length + 1 : check.current + 1}
            end={{
              title: check.finished ? "Check complete" : "End of the check",
              note: check.finished ? (
                <Stack gap="sm">
                  <Text tone="muted">Each explanation was rated; see what to look at next.</Text>
                  <Inline>
                    <LinkButton href={coursePage}>See full overview</LinkButton>
                    <LinkButton href={`${coursePage}/check`} variant="outline">
                      Start another check
                    </LinkButton>
                  </Inline>
                </Stack>
              ) : (
                <Text tone="muted">The ratings appear here once every question is answered.</Text>
              ),
            }}
            pages={check.items.map((topic, index) => {
              const open = !check.finished && index === check.current;
              const source = topic.question.material ? (
                <ExternalLink href={materialHref(topic.question.material.id, topic.question.material.page)}>
                  {topic.question.sourceLabel ?? "course notes"}
                </ExternalLink>
              ) : (
                "course notes"
              );
              return {
                id: topic.conceptId,
                label: `Question ${index + 1}`,
                unfinished: !topic.attempt,
                meta: (
                  <Inline>
                    <Pill tone="neutral">{topic.conceptName}</Pill>
                    {topic.attempt && <RatingBadge value={topic.attempt.score} />}
                  </Inline>
                ),
                content: topic.attempt ? (
                  <Stack gap="sm">
                    <Text tone="muted">Source: {source}</Text>
                    <Text strong>{topic.question.prompt}</Text>
                    <Text tone="muted" size="xs">
                      Your answer
                    </Text>
                    <Text preserve>{topic.attempt.answerText}</Text>
                    <Text>{topic.attempt.feedback}</Text>
                  </Stack>
                ) : open ? (
                  <Stack gap="sm">
                    <Text tone="muted">Source: {source}</Text>
                    <Text strong>{topic.question.prompt}</Text>
                    <form action={submitCheckAnswerAction}>
                      <input type="hidden" name="sessionId" value={check.id} />
                      <Stack gap="sm">
                        <AnswerBox
                          key={topic.question.id}
                          name="answer"
                          label="Your explanation"
                          placeholder="Type your explanation here…"
                          maxWords={MAX_ANSWER_WORDS}
                          note="your answer remains your own"
                        />
                        <Inline justify="end">
                          <SubmitButton pendingLabel="Evaluating…">Submit answer</SubmitButton>
                        </Inline>
                      </Stack>
                    </form>
                  </Stack>
                ) : (
                  <Text tone="muted">
                    This question on {topic.conceptName} opens after you answer Question{" "}
                    {check.current + 1}.
                  </Text>
                ),
              };
            })}
          />
        </Card>

        <Card title="Results so far">
          <Stack as="ul">
            {check.items.map((topic) => (
              <li key={topic.conceptId}>
                <Inline justify="between">
                  <Text strong>{topic.conceptName}</Text>
                  {topic.attempt ? (
                    <RatingBadge value={topic.attempt.score} />
                  ) : (
                    <Pill tone="neutral">Not answered</Pill>
                  )}
                </Inline>
                {topic.attempt && !check.finished && <Text tone="muted">{topic.attempt.feedback}</Text>}
              </li>
            ))}
          </Stack>
          <Inline>
            <LinkButton href={coursePage} variant="outline">
              See full overview
            </LinkButton>
          </Inline>
        </Card>
      </Stack>
    </>
  );
}
