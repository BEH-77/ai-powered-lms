import assert from "node:assert/strict";
import { test } from "node:test";
import { assignmentAvailability } from "@/lib/assignment-availability";

test("assignment availability at the deadline and after hand-in", () => {
  const deadline = "2026-10-01 12:00:00.000000";
  const later = "2026-10-01 12:00:00.000001";
  const open = { is_archived: 0, status: "Published", due_at: deadline, submitted_at: null, submission_status: null };
  const submitted = { ...open, submitted_at: deadline, submission_status: "Submitted" };

  assert.equal(assignmentAvailability(open, deadline), "working");
  assert.equal(assignmentAvailability(open, later), "unavailable");
  assert.equal(assignmentAvailability({ ...open, status: "Closed" }, deadline), "unavailable");
  assert.equal(assignmentAvailability(submitted, deadline), "review");
  assert.equal(assignmentAvailability(submitted, later), "practice");
  assert.equal(assignmentAvailability({ ...submitted, status: "Closed" }, deadline), "practice");
  assert.equal(assignmentAvailability({ ...submitted, submission_status: "Graded" }, deadline), "practice");
  assert.equal(assignmentAvailability({ ...submitted, is_archived: 1 }, later), "unavailable");
});
