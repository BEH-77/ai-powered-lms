import { startPracticeAction } from "@/app/student/practice/actions";
import { SubmitButton } from "@/components/shared/submit-button";

/** Starts (or continues) practice on one concept. Used wherever a concept is listed. */
export function PracticeButton({
  courseId,
  conceptId,
  label = "Practice",
  variant = "outline",
  disabled,
  className,
}: {
  courseId: string;
  conceptId: string;
  label?: string;
  variant?: "default" | "outline";
  disabled?: boolean;
  className?: string;
}) {
  return (
    <form action={startPracticeAction}>
      <input type="hidden" name="courseId" value={courseId} />
      <input type="hidden" name="conceptId" value={conceptId} />
      <SubmitButton variant={variant} pendingLabel="Starting…" disabled={disabled} className={className}>
        {label}
      </SubmitButton>
    </form>
  );
}
