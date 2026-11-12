import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  MAX_FEEDBACK_NOTE,
  assignedStatus,
  assignmentProblem,
  byWeakThenName,
  groupHintUses,
  parseTarget,
  type HintUse,
} from "@/lib/assigned-practice";

const at = (minutes: number) => new Date(Date.UTC(2026, 10, 10, 9, minutes));

describe("assigning practice and feedback (FR-041)", () => {
  it("needs a concept, a note, or both", () => {
    assert.match(assignmentProblem({ conceptId: null, note: "   " }) ?? "", /Choose a concept/);
    assert.equal(assignmentProblem({ conceptId: "c1", note: "" }), null);
    assert.equal(assignmentProblem({ conceptId: null, note: "Well done." }), null);
    assert.equal(assignmentProblem({ conceptId: "c1", note: "Try these." }), null);
  });

  it("limits the length of the note", () => {
    assert.equal(assignmentProblem({ conceptId: "c1", note: "x".repeat(MAX_FEEDBACK_NOTE) }), null);
    assert.match(
      assignmentProblem({ conceptId: "c1", note: "x".repeat(MAX_FEEDBACK_NOTE + 1) }) ?? "",
      /under 1000 characters/
    );
  });

  it("reads who the assignment is for", () => {
    assert.deepEqual(parseTarget("student:abc"), { kind: "STUDENT", id: "abc" });
    assert.deepEqual(parseTarget("section:s1"), { kind: "SECTION", id: "s1" });
    for (const bad of ["", "student:", "course:c1", "student:a:b", "abc"]) {
      assert.equal(parseTarget(bad), null, bad);
    }
  });

  it("derives whether assigned practice was done from the practice sessions", () => {
    const assigned = { hasConcept: true, createdAt: at(0) };
    assert.equal(assignedStatus(assigned, []), "TODO");
    // A session that ended before the practice was assigned does not count.
    assert.equal(assignedStatus(assigned, [{ endedAt: at(-30), answers: 5 }]), "TODO");
    assert.equal(
      assignedStatus(assigned, [
        { endedAt: at(-30), answers: 5 },
        { endedAt: null, answers: 2 },
      ]),
      "STARTED"
    );
    assert.equal(
      assignedStatus(assigned, [
        { endedAt: null, answers: 0 },
        { endedAt: at(20), answers: 4 },
      ]),
      "DONE"
    );
    assert.equal(assignedStatus(assigned, [{ endedAt: at(0), answers: 1 }]), "DONE");
    // A session that was opened and closed without an answer is not practice.
    assert.equal(assignedStatus(assigned, [{ endedAt: at(20), answers: 0 }]), "TODO");
    // A note on its own has nothing to do.
    assert.equal(
      assignedStatus({ hasConcept: false, createdAt: at(0) }, [{ endedAt: at(20), answers: 3 }]),
      "NOTE"
    );
  });

  it("orders the roster by weak concepts, then by name", () => {
    const roster = [
      { name: "Omar", weak: 1 },
      { name: "Amine", weak: 3 },
      { name: "Karim", weak: 1 },
      { name: "Lina", weak: 0 },
    ];
    assert.deepEqual(
      roster.sort(byWeakThenName).map((r) => r.name),
      ["Amine", "Karim", "Omar", "Lina"]
    );
  });
});

describe("hint history by attempt (FR-059)", () => {
  const use = (minutes: number, over: Partial<HintUse> = {}): HintUse => ({
    at: at(minutes),
    sessionId: "s1",
    sessionStartedAt: at(0),
    number: 1,
    text: "Count how often the inner body runs.",
    questionId: "q1",
    questionPrompt: "How many times does the inner body run?",
    conceptName: "Nested loops",
    ...over,
  });

  it("groups hints by session and question, newest attempt first", () => {
    const attempts = groupHintUses([
      use(12, { number: 2, text: "Multiply the two loop counts." }),
      use(5),
      use(20, { questionId: "q2", questionPrompt: "Explain nested loops." }),
      use(70, {
        sessionId: "s2",
        sessionStartedAt: at(60),
        questionId: "q9",
        questionPrompt: "Define recursion.",
        conceptName: "Recursion",
      }),
    ]);
    assert.deepEqual(
      attempts.map((a) => [a.key, a.hintCount, a.conceptNames]),
      [
        ["s2", 1, ["Recursion"]],
        ["s1", 3, ["Nested loops"]],
      ]
    );
    const first = attempts[1];
    assert.deepEqual(
      first.questions.map((q) => [q.questionId, q.hints.map((h) => h.number)]),
      [
        ["q1", [1, 2]],
        ["q2", [1]],
      ]
    );
    // Hints are listed in the order they were asked for.
    assert.equal(first.questions[0].hints[0].at < first.questions[0].hints[1].at, true);
    assert.equal(first.startedAt.getTime(), at(0).getTime());
  });

  it("groups hints outside a session by day", () => {
    const attempts = groupHintUses([
      use(5, { sessionId: null, sessionStartedAt: null }),
      use(15, { sessionId: null, sessionStartedAt: null, number: 2 }),
    ]);
    assert.equal(attempts.length, 1);
    assert.equal(attempts[0].key, "day-2026-11-10");
    assert.equal(attempts[0].hintCount, 2);
    assert.equal(attempts[0].startedAt.getTime(), at(5).getTime());
  });

  it("returns nothing for a student who asked for no hints", () => {
    assert.deepEqual(groupHintUses([]), []);
  });
});
