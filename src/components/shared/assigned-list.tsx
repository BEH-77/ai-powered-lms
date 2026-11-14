import { PracticeButton } from "@/components/shared/practice-button";
import { Pill, type PillTone } from "@/components/shared/ui";
import { ASSIGNED_STATUS_LABEL, type AssignedStatus } from "@/lib/assigned-practice";
import { shortDate } from "@/lib/dates";
import type { StudentAssigned } from "@/server/assigned-practice";

const STATUS_TONE: Record<AssignedStatus, PillTone> = {
  NOTE: "neutral",
  TODO: "amber",
  STARTED: "blue",
  DONE: "green",
};

/** FR-041, student side: practice and feedback notes from the student's instructors. */
export function AssignedList({ items }: { items: StudentAssigned[] }) {
  return (
    <ul className="space-y-2">
      {items.map((item) => (
        <li key={item.id} className="rounded-lg border border-primary/15 bg-primary/5 px-4 py-3 text-sm">
          <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1.5">
            <p className="min-w-0">
              <span className="font-semibold">
                {item.conceptName ? `Practice: ${item.conceptName}` : "Feedback note"}
              </span>
              <span className="text-muted-foreground"> · {item.courseTitle}</span>
            </p>
            {item.status !== "NOTE" && (
              <Pill tone={STATUS_TONE[item.status]}>{ASSIGNED_STATUS_LABEL[item.status]}</Pill>
            )}
          </div>
          {item.note && (
            <blockquote className="mt-1.5 border-l-2 border-primary/40 pl-3 whitespace-pre-line">
              {item.note}
            </blockquote>
          )}
          <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs text-muted-foreground">
              {item.assignedBy ?? "Your instructor"} · {shortDate(item.createdAt)}
              {item.forSection ? " · for your whole section" : " · for you"}
            </p>
            {item.conceptId && item.canPractise && (
              <PracticeButton
                courseId={item.courseId}
                conceptId={item.conceptId}
                label={
                  item.status === "DONE"
                    ? "Practice again"
                    : item.status === "STARTED"
                      ? "Continue"
                      : "Practice"
                }
                variant={item.status === "DONE" ? "outline" : "default"}
              />
            )}
          </div>
        </li>
      ))}
    </ul>
  );
}
