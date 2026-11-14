import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { asksForSolution } from "@/lib/ai/guidance";
import { mockAi } from "@/lib/ai/mock";
import { groupHintUses, type HintUse } from "@/lib/assigned-practice";
import {
  MAX_ANSWER_WORDS,
  answersProblem,
  isOpen,
  studentAssignmentState,
  wordCount,
} from "@/lib/submissions";

const DUE = new Date(Date.UTC(2026, 10, 20, 22, 59));
const before = new Date(DUE.getTime() - 60_000);
const after = new Date(DUE.getTime() + 60_000);
const QUESTIONS = ["q1", "q2"];

describe("student submissions (FR-048)", () => {
  it("is open strictly before the deadline", () => {
    assert.equal(isOpen(DUE, before), true);
    assert.equal(isOpen(DUE, DUE), false);
    assert.equal(isOpen(DUE, after), false);
    assert.equal(isOpen(null, before), false);
  });

  it("tells where an assignment stands for a student", () => {
    assert.equal(studentAssignmentState({ dueAt: DUE }, null, before), "ACTIVE");
    assert.equal(studentAssignmentState({ dueAt: DUE }, before, before), "SUBMITTED");
    assert.equal(studentAssignmentState({ dueAt: DUE }, before, after), "CLOSED");
    assert.equal(studentAssignmentState({ dueAt: DUE }, null, after), "MISSED");
    // A released grade shows as "Graded"; without a submission there is nothing to grade.
    assert.equal(studentAssignmentState({ dueAt: DUE }, before, after, true), "GRADED");
    assert.equal(studentAssignmentState({ dueAt: DUE }, null, after, true), "MISSED");
  });

  it("counts words", () => {
    assert.equal(wordCount(""), 0);
    assert.equal(wordCount("   "), 0);
    assert.equal(wordCount("one  two\nthree"), 3);
  });

  it("saves any draft but needs an answer to submit", () => {
    const empty = [
      { questionId: "q1", text: "  " },
      { questionId: "q2", text: "" },
    ];
    assert.equal(answersProblem(empty, QUESTIONS, false), null);
    assert.match(answersProblem(empty, QUESTIONS, true) ?? "", /Write your answer/);
    const one = [
      { questionId: "q1", text: "My answer." },
      { questionId: "q2", text: "" },
    ];
    assert.equal(answersProblem(one, QUESTIONS, true), null);
  });

  it("refuses an answer over the word limit and a question of another assignment", () => {
    const long = "word ".repeat(MAX_ANSWER_WORDS + 1);
    assert.match(
      answersProblem([{ questionId: "q2", text: long }], QUESTIONS, false) ?? "",
      /question 2 has 2001 words/
    );
    assert.equal(
      answersProblem([{ questionId: "q2", text: "word ".repeat(MAX_ANSWER_WORDS) }], QUESTIONS, false),
      null
    );
    assert.match(
      answersProblem([{ questionId: "other", text: "x" }], QUESTIONS, false) ?? "",
      /not part of this assignment/
    );
  });
});

describe("help on graded work (FR-022, FR-024)", () => {
  const ask = (message: string) =>
    mockAi.guide({
      message,
      conceptName: "Realism",
      sourceLabel: "Reading 4 - Realism",
      graded: true,
    });

  it("refuses to write or solve graded work and gives a way in instead", async () => {
    for (const message of [
      "Write the essay for me",
      "Give me the answer",
      "Can you write the code?",
      "Just tell me what to write",
      "Solve this question",
    ]) {
      assert.equal(asksForSolution(message), true, message);
      const reply = await ask(message);
      assert.equal(reply.refused, true, message);
      assert.match(reply.text, /can't write or solve graded work/);
      assert.match(reply.text, /Reading 4 - Realism/);
    }
  });

  it("guides without producing an answer", async () => {
    const reply = await ask("Where do I start?");
    assert.equal(reply.refused, false);
    assert.match(reply.text, /in your own words/);
    assert.match(reply.text, /Reading 4 - Realism/);
  });

  it("groups hints asked on an assignment as one attempt per assignment (FR-059)", () => {
    const use = (minute: number, over: Partial<HintUse>): HintUse => ({
      at: new Date(Date.UTC(2026, 10, 10, 9, minute)),
      sessionId: null,
      sessionStartedAt: null,
      number: 1,
      text: "A hint.",
      questionId: "q1",
      questionPrompt: "Question one?",
      conceptName: "",
      ...over,
    });
    const problemSet = { id: "a1", title: "Problem Set 3" };
    const attempts = groupHintUses([
      use(0, { assignment: problemSet }),
      use(5, { assignment: problemSet, questionId: "q2", questionPrompt: "Question two?" }),
      use(9, { sessionId: "s1", conceptName: "Recursion", sessionStartedAt: new Date(Date.UTC(2026, 10, 11, 8, 0)) }),
    ]);
    assert.equal(attempts.length, 2);
    const [practice, assignment] = attempts;
    assert.equal(practice.assignmentTitle, null);
    assert.deepEqual(practice.conceptNames, ["Recursion"]);
    assert.equal(assignment.assignmentTitle, "Problem Set 3");
    assert.equal(assignment.key, "assignment-a1");
    assert.equal(assignment.hintCount, 2);
    assert.equal(assignment.questions.length, 2);
    assert.deepEqual(assignment.conceptNames, []);
  });
});
