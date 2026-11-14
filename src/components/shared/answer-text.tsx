import { splitAtExcerpt } from "@/lib/grading";
import { cn } from "@/lib/utils";

/**
 * A student's answer as written, with the passage a correction rests on
 * highlighted (FR-050). Code keeps its indentation.
 */
export function AnswerText({
  text,
  excerpt = "",
  code = false,
}: {
  text: string;
  excerpt?: string;
  code?: boolean;
}) {
  const parts = splitAtExcerpt(text, excerpt);
  return (
    <div
      className={cn(
        "rounded-lg border border-primary/15 bg-primary/5 px-4 py-3 text-sm whitespace-pre-wrap",
        code && "font-mono text-xs leading-relaxed"
      )}
    >
      {text === "" ? (
        <span className="text-muted-foreground">No answer.</span>
      ) : parts ? (
        <>
          {parts.before}
          <mark className="rounded bg-transparent font-semibold text-primary underline decoration-primary/40 decoration-2 underline-offset-4">
            {parts.marked}
          </mark>
          {parts.after}
        </>
      ) : (
        text
      )}
    </div>
  );
}
