import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { draftCorrection, type GradingInput } from "@/lib/ai/grading";
import { MAX_FEEDBACK, cleanFeedback, groupFeedback } from "@/lib/feedback";

const RUBRIC = [
  { name: "Concept accuracy", description: "Costs of nested loops multiply.", weight: 40 },
  { name: "Evidence from sources", description: "Every result needs a one-sentence reason, also for an empty list.", weight: 30 },
  { name: "Reasoning", description: "The argument follows from the evidence.", weight: 20 },
  { name: "Writing and clarity", description: "Clear.", weight: 10 },
];
const CONCEPTS = [
  { name: "Time complexity", description: "How the number of operations grows with the input size." },
  { name: "Nested loops", description: "The costs of nested loops multiply." },
  { name: "Recursion", description: "A function calls itself until a base case." },
];
const LOOPS: GradingInput["question"] = {
  type: "SHORT",
  prompt:
    "A loop runs n times and, inside it, a second loop runs n times. State the time complexity of the whole fragment in big-O notation and give the reason in one sentence.",
  maxPoints: 5,
};
const CODE: GradingInput["question"] = {
  type: "CODE",
  prompt:
    "Write a recursive function sum_list(values) that returns the sum of a list of numbers without using a loop. State its time complexity.",
  maxPoints: 10,
};
const draft = (question: GradingInput["question"], answer: string) =>
  draftCorrection({ question, answer, criteria: RUBRIC, concepts: CONCEPTS });

const STRONG =
  "O(n^2). The inner loop runs n times for each of the n passes of the outer loop, so the costs multiply: n times n.";
const OKAY = "O(n^2) because there are two loops.";
const WRONG = "O(2n), which is O(n). The first loop costs n and the second loop costs n, so I add them.";
const LOOPY = "def sum_list(values):\n    total = 0\n    for v in values:\n        total += v\n    return total";

describe("draft feedback with its evidence (FR-063)", () => {
  it("drafts feedback about the passage that cost the most, filed under a kind of issue", () => {
    const wrong = draft(LOOPS, WRONG);
    assert.equal(wrong.excerpt, "O(2n), which is O(n).");
    assert.equal(wrong.feedback?.category, "Typical error: Time complexity");
    assert.match(wrong.feedback!.text, /^A typical error with Time complexity shows in this passage: /);

    const thin = draft(LOOPS, OKAY);
    assert.equal(thin.feedback?.category, "Time complexity not explained");
    assert.match(thin.feedback!.text, /named here but not explained/);
  });

  it("points at the line of code the feedback is about", () => {
    const loopy = draft(CODE, LOOPY);
    assert.equal(loopy.excerpt, "for v in values:");
    assert.equal(loopy.feedback?.category, "Loop instead of recursion");
    assert.match(loopy.feedback!.text, /Replace the loop with a call of the function/);
    // The excerpt is a line of the student's own code.
    assert.equal(LOOPY.includes(loopy.excerpt), true);
  });

  it("drafts no feedback when nothing was lost or nothing was answered", () => {
    assert.equal(draft(LOOPS, STRONG).feedback, null);
    assert.equal(draft(LOOPS, "   ").feedback, null);
  });

  it("is deterministic and never empty", () => {
    for (const [question, answer] of [
      [LOOPS, OKAY],
      [LOOPS, WRONG],
      [CODE, LOOPY],
    ] as const) {
      const first = draft(question, answer).feedback!;
      assert.deepEqual(draft(question, answer).feedback, first);
      assert.equal(first.category.length > 0 && first.text.length > 0, true);
      assert.equal(first.text.length <= MAX_FEEDBACK, true);
    }
  });
});

describe("editing feedback (FR-064)", () => {
  it("keeps what the instructor typed, without the spaces around it", () => {
    assert.deepEqual(cleanFeedback("  Check the loop bound.\n"), {
      ok: true,
      text: "Check the loop bound.",
    });
    assert.equal(cleanFeedback("x".repeat(MAX_FEEDBACK)).ok, true);
  });

  it("refuses empty and overlong feedback", () => {
    assert.deepEqual(cleanFeedback("   "), {
      ok: false,
      error: "Write the feedback the student should read.",
    });
    const long = cleanFeedback("x".repeat(MAX_FEEDBACK + 1));
    assert.equal(!long.ok && /under 1000 characters/.test(long.error), true);
  });

  it("groups the queue by kind of issue, the most drafts first", () => {
    const groups = groupFeedback([
      { category: "Missing base case", draft: false },
      { category: "Off-by-one errors", draft: true },
      { category: "Missing base case", draft: false },
      { category: "Off-by-one errors", draft: true },
      { category: "Code layout", draft: true },
      { category: "Missing return statement", draft: false },
    ]);
    assert.deepEqual(groups, [
      { category: "Off-by-one errors", total: 2, drafts: 2 },
      { category: "Code layout", total: 1, drafts: 1 },
      { category: "Missing base case", total: 2, drafts: 0 },
      { category: "Missing return statement", total: 1, drafts: 0 },
    ]);
    assert.deepEqual(groupFeedback([]), []);
  });
});
