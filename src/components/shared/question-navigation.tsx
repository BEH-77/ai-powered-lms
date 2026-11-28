import Link from "next/link";
import { Check, ChevronLeft, ChevronRight, List } from "lucide-react";
import { cn } from "@/lib/utils";

type QuestionLink = { question_id: number; position: number };

export function questionHref(assignment: number, question: number) {
  return `/student/assignments?open=${assignment}&question=${question}#current-question`;
}

const turnLink =
  "inline-flex min-h-10 items-center gap-1 rounded-md border px-2.5 text-sm font-semibold text-primary outline-none hover:bg-primary/10 focus-visible:ring-2 focus-visible:ring-ring";

export function QuestionNavigation({ assignment, questions, current, completed }: {
  assignment: number;
  questions: QuestionLink[];
  current: number;
  completed: Set<number>;
}) {
  const index = questions.findIndex((question) => question.question_id === current);
  const previous = questions[index - 1];
  const next = questions[index + 1];
  return <nav aria-label="Assignment questions" className="space-y-3">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <p className="num text-sm font-semibold">Question {index + 1} of {questions.length}</p>
      <details key={current} className="relative z-10">
        <summary className="flex min-h-10 cursor-pointer list-none items-center gap-1.5 rounded-md border px-2.5 text-sm font-semibold outline-none hover:bg-primary/10 focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-details-marker]:hidden">
          <List size={16} aria-hidden /> Contents
        </summary>
        <ol className="absolute top-full right-0 mt-2 grid max-h-64 w-48 max-w-[calc(100vw-4rem)] gap-1 overflow-auto rounded-lg border bg-popover p-2 text-popover-foreground shadow-raised">
          {questions.map((question) => <li key={question.question_id}>
            <Link href={questionHref(assignment, question.question_id)} aria-current={current === question.question_id ? "page" : undefined}
              prefetch={false}
              className={cn("flex min-h-9 items-center justify-between gap-2 rounded-md px-2 text-sm outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring", current === question.question_id && "bg-primary/10 font-semibold")}>
              Question {question.position}
              {completed.has(question.question_id) && <><Check size={14} className="text-primary" aria-hidden /><span className="sr-only">Answered</span></>}
            </Link>
          </li>)}
        </ol>
      </details>
    </div>
    <div className="flex flex-wrap items-center justify-between gap-2 border-b pb-3">
      {previous && <Link href={questionHref(assignment, previous.question_id)} className={turnLink}><ChevronLeft size={16} aria-hidden /> Previous</Link>}
      {next && <Link href={questionHref(assignment, next.question_id)} className={cn(turnLink, "ml-auto")}>Next <ChevronRight size={16} aria-hidden /></Link>}
    </div>
  </nav>;
}
