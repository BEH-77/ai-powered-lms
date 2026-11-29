import { utcTimestamp } from "./lms";
import type { StudentAssignment } from "@/server/repositories/assignments";

type AssignmentState = Pick<StudentAssignment,
  "is_archived" | "status" | "due_at" | "submitted_at" | "submission_status"
>;

export function assignmentAvailability(row: AssignmentState, now = utcTimestamp()) {
  if (row.is_archived) return "unavailable";
  if (row.submitted_at === null) {
    return row.status === "Published" && now <= row.due_at ? "working" : "unavailable";
  }
  if (row.submission_status === "Graded" || row.status === "Closed" || row.due_at < now) return "practice";
  return "review";
}

export function acceptsAttempts(row: AssignmentState) {
  const availability = assignmentAvailability(row);
  return availability === "working" || availability === "practice";
}
