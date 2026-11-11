import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Check } from "lucide-react";
import { CourseTabs } from "@/components/shared/course-tabs";
import { SubmitButton } from "@/components/shared/submit-button";
import {
  Card,
  EmptyState,
  Field,
  Flash,
  LinkButton,
  PageHeader,
  Pill,
  RowLink,
  inputClass,
  param,
} from "@/components/shared/ui";
import { AI_LABEL } from "@/lib/ai";
import { requireCourseInstructor } from "@/lib/authz";
import { db } from "@/lib/db";
import { citation, materialHref } from "@/lib/materials";
import { DIFFICULTY_LEVELS, QUESTION_TYPE_LABEL, optionLetter } from "@/lib/questions";
import { cn } from "@/lib/utils";
import { countQuestionsByStatus, getQuestion, listQuestions } from "@/server/questions";
import {
  generateQuestionsAction,
  reviewQuestionAction,
  saveQuestionAction,
} from "./actions";

export const metadata: Metadata = { title: "Question review · Schola" };

const FILTERS = [
  { key: "PROPOSED", label: "To review" },
  { key: "APPROVED", label: "Approved" },
  { key: "REJECTED", label: "Rejected" },
] as const;
type Filter = (typeof FILTERS)[number]["key"];

// WF-10 · Question review queue (FR-012–FR-015).
export default async function QuestionReviewPage({
  params,
  searchParams,
}: {
  params: Promise<{ courseId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { courseId } = await params;
  await requireCourseInstructor(courseId);
  const query = await searchParams;
  const filter: Filter = FILTERS.some((f) => f.key === param(query.filter))
    ? (param(query.filter) as Filter)
    : "PROPOSED";

  const [course, counts, questions, concepts] = await Promise.all([
    db.course.findUnique({ where: { id: courseId }, select: { title: true } }),
    countQuestionsByStatus(courseId),
    listQuestions(courseId, filter),
    db.concept.findMany({
      where: { courseId, status: "PUBLISHED" },
      orderBy: { createdAt: "asc" },
      select: { id: true, name: true },
    }),
  ]);
  if (!course) notFound();

  const selectedId = param(query.q) ?? questions[0]?.id;
  const selected = selectedId ? await getQuestion(courseId, selectedId) : null;
  const editing = param(query.edit) === "1" && selected !== null;
  const base = `/instructor/courses/${courseId}/questions`;

  return (
    <>
      <PageHeader
        title="Question review"
        subtitle={`Approve questions before students see them · ${course.title}`}
        back={{ href: "/instructor/courses", label: "My courses" }}
      />
      <CourseTabs courseId={courseId} current="questions" />
      <Flash notice={query.notice} error={query.error} />

      <div className="grid items-start gap-4 lg:grid-cols-[1fr_1.5fr]">
        <Card title="Generated questions" action={<Pill tone="neutral">{AI_LABEL}</Pill>}>
          <form action={generateQuestionsAction} className="mb-4 flex flex-wrap items-end gap-2">
            <input type="hidden" name="courseId" value={courseId} />
            <Field label="Generate for concept" htmlFor="conceptId" className="min-w-40 flex-1">
              <select
                id="conceptId"
                name="conceptId"
                required
                className={inputClass}
                disabled={concepts.length === 0}
              >
                {concepts.map((concept) => (
                  <option key={concept.id} value={concept.id}>
                    {concept.name}
                  </option>
                ))}
              </select>
            </Field>
            <SubmitButton variant="outline" pendingLabel="Generating…" disabled={concepts.length === 0}>
              Generate
            </SubmitButton>
          </form>
          {concepts.length === 0 && (
            <p className="mb-4 text-sm text-muted-foreground">
              Publish the concept list first (Materials and concepts).
            </p>
          )}

          <div role="group" aria-label="Filter questions" className="mb-3 flex flex-wrap gap-1.5">
            {FILTERS.map((f) => (
              <Link
                key={f.key}
                href={`${base}?filter=${f.key}`}
                aria-current={f.key === filter ? "true" : undefined}
                className={cn(
                  "rounded-full border px-3 py-1 text-xs font-semibold",
                  f.key === filter
                    ? "border-primary bg-primary text-primary-foreground"
                    : "border-border bg-card text-foreground hover:bg-muted"
                )}
              >
                {f.label} ({counts[f.key]})
              </Link>
            ))}
          </div>

          {questions.length === 0 ? (
            <EmptyState title={filter === "PROPOSED" ? "Nothing to review" : "No questions here"}>
              {filter === "PROPOSED" && "Generate questions for a concept to fill the queue."}
            </EmptyState>
          ) : (
            <ul className="max-h-[32rem] space-y-2 overflow-y-auto pr-1">
              {questions.map((question) => (
                <li key={question.id}>
                  <RowLink
                    href={`${base}?filter=${filter}&q=${question.id}`}
                    active={question.id === selected?.id}
                  >
                    <span>
                      {question.concept.name} • {QUESTION_TYPE_LABEL[question.type]}
                    </span>
                    <span className="text-xs text-muted-foreground">
                      Difficulty {question.difficulty}
                    </span>
                  </RowLink>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card>
          {!selected ? (
            <EmptyState title="Select a question">
              Choose a question on the left to review it.
            </EmptyState>
          ) : editing ? (
            <form action={saveQuestionAction} className="space-y-4">
              <input type="hidden" name="courseId" value={courseId} />
              <input type="hidden" name="questionId" value={selected.id} />
              <input type="hidden" name="filter" value={filter} />
              <h2 className="text-lg font-bold">
                Edit question · {selected.concept.name} · {QUESTION_TYPE_LABEL[selected.type]}
              </h2>
              <Field label="Question" htmlFor="prompt">
                <textarea
                  id="prompt"
                  name="prompt"
                  rows={3}
                  required
                  maxLength={1000}
                  defaultValue={selected.prompt}
                  className={inputClass}
                />
              </Field>
              <Field label="Difficulty" htmlFor="difficulty">
                <select
                  id="difficulty"
                  name="difficulty"
                  defaultValue={selected.difficulty}
                  className={`${inputClass} max-w-32`}
                >
                  {DIFFICULTY_LEVELS.map((level) => (
                    <option key={level} value={level}>
                      {level}
                    </option>
                  ))}
                </select>
              </Field>
              {selected.type === "MCQ" ? (
                <fieldset className="space-y-2">
                  <legend className="text-sm font-semibold">
                    Options (select the correct one)
                  </legend>
                  {[...selected.options, { id: "new", text: "", isCorrect: false }].map(
                    (option, index) => (
                      <div key={option.id} className="flex items-center gap-2">
                        <input
                          type="radio"
                          name="correct"
                          value={index}
                          defaultChecked={option.isCorrect}
                          aria-label={`Option ${optionLetter(index)} is correct`}
                          className="size-4 accent-primary"
                        />
                        <input
                          name="option"
                          defaultValue={option.text}
                          maxLength={400}
                          aria-label={`Option ${optionLetter(index)}`}
                          placeholder={option.id === "new" ? "Add another option (optional)" : ""}
                          className={inputClass}
                        />
                      </div>
                    )
                  )}
                </fieldset>
              ) : (
                <Field
                  label="What a correct answer must contain"
                  htmlFor="modelAnswer"
                  hint="Used to evaluate student answers; shown to students only after an attempt."
                >
                  <textarea
                    id="modelAnswer"
                    name="modelAnswer"
                    rows={4}
                    maxLength={2000}
                    defaultValue={selected.modelAnswer}
                    className={inputClass}
                  />
                </Field>
              )}
              <Field label="Explanation shown after an attempt" htmlFor="explanation">
                <textarea
                  id="explanation"
                  name="explanation"
                  rows={3}
                  maxLength={2000}
                  defaultValue={selected.explanation}
                  className={inputClass}
                />
              </Field>
              <Field
                label="Guiding hints (one per line)"
                htmlFor="hints"
                hint="Hints must guide without giving the answer. Students only see hints of approved questions."
              >
                <textarea
                  id="hints"
                  name="hints"
                  rows={3}
                  defaultValue={selected.hints.map((hint) => hint.text).join("\n")}
                  className={inputClass}
                />
              </Field>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <LinkButton href={`${base}?filter=${filter}&q=${selected.id}`} variant="outline">
                  Cancel
                </LinkButton>
                <span className="flex flex-wrap gap-2">
                  <SubmitButton name="intent" value="save" variant="outline">
                    Save
                  </SubmitButton>
                  <SubmitButton name="intent" value="approve">
                    Save and approve
                  </SubmitButton>
                </span>
              </div>
            </form>
          ) : (
            <>
              <div className="flex flex-wrap items-center gap-2">
                <Pill>Difficulty {selected.difficulty}</Pill>
                <Pill tone="neutral">{QUESTION_TYPE_LABEL[selected.type]}</Pill>
                <Pill tone="neutral">{selected.concept.name}</Pill>
                <Pill
                  tone={
                    selected.status === "APPROVED"
                      ? "green"
                      : selected.status === "REJECTED"
                        ? "red"
                        : "amber"
                  }
                >
                  {selected.status === "APPROVED"
                    ? "Approved"
                    : selected.status === "REJECTED"
                      ? "Rejected"
                      : "Proposed"}
                </Pill>
              </div>
              <h2 className="mt-4 text-lg font-bold whitespace-pre-wrap">{selected.prompt}</h2>

              {selected.type === "MCQ" ? (
                <ul className="mt-4 space-y-2">
                  {selected.options.map((option, index) => (
                    <li
                      key={option.id}
                      className={cn(
                        "flex items-start gap-2 rounded-lg border px-3.5 py-2.5 text-sm",
                        option.isCorrect
                          ? "border-emerald-300 bg-emerald-50"
                          : "border-primary/15 bg-primary/5"
                      )}
                    >
                      <span className="font-semibold">{optionLetter(index)}.</span>
                      <span className="flex-1">{option.text}</span>
                      {option.isCorrect && (
                        <span className="flex items-center gap-1 text-xs font-semibold text-emerald-800">
                          <Check className="size-3.5" aria-hidden /> Correct
                        </span>
                      )}
                    </li>
                  ))}
                </ul>
              ) : (
                <div className="mt-4 rounded-lg border border-primary/15 bg-primary/5 px-3.5 py-2.5 text-sm">
                  <p className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
                    A correct answer contains
                  </p>
                  <p className="mt-1 whitespace-pre-wrap">{selected.modelAnswer}</p>
                </div>
              )}

              {selected.explanation && (
                <p className="mt-3 text-sm">
                  <span className="font-semibold">Explanation after an attempt: </span>
                  {selected.explanation}
                </p>
              )}
              {selected.hints.length > 0 && (
                <div className="mt-3 text-sm">
                  <p className="font-semibold">Guiding hints</p>
                  <ol className="mt-1 list-decimal space-y-1 pl-5">
                    {selected.hints.map((hint) => (
                      <li key={hint.id}>{hint.text}</li>
                    ))}
                  </ol>
                </div>
              )}

              <p className="mt-4 text-sm text-muted-foreground">
                Source:{" "}
                {selected.material && selected.sourcePage ? (
                  <a
                    href={materialHref(selected.material.id, selected.sourcePage)}
                    target="_blank"
                    rel="noreferrer"
                    className="font-medium text-primary underline-offset-4 hover:underline"
                  >
                    {citation({
                      fileName: selected.material.fileName,
                      pageStart: selected.sourcePage,
                      pageEnd: selected.sourcePage,
                    })}
                  </a>
                ) : (
                  "no course resource linked"
                )}
              </p>

              <div className="mt-6 flex flex-wrap items-center justify-between gap-2">
                <span className="flex flex-wrap gap-2">
                  {selected.status !== "REJECTED" && (
                    <form action={reviewQuestionAction}>
                      <input type="hidden" name="courseId" value={courseId} />
                      <input type="hidden" name="questionId" value={selected.id} />
                      <input type="hidden" name="filter" value={filter} />
                      <SubmitButton name="decision" value="REJECTED" variant="outline">
                        Reject
                      </SubmitButton>
                    </form>
                  )}
                  <LinkButton
                    href={`${base}?filter=${filter}&q=${selected.id}&edit=1`}
                    variant="outline"
                  >
                    Edit
                  </LinkButton>
                </span>
                {selected.status !== "APPROVED" && (
                  <form action={reviewQuestionAction}>
                    <input type="hidden" name="courseId" value={courseId} />
                    <input type="hidden" name="questionId" value={selected.id} />
                    <input type="hidden" name="filter" value={filter} />
                    <SubmitButton name="decision" value="APPROVED">
                      Approve
                    </SubmitButton>
                  </form>
                )}
              </div>
            </>
          )}
        </Card>
      </div>
    </>
  );
}
