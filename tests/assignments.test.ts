import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  DEFAULT_POINTS,
  MAX_HINT,
  MAX_HINTS,
  MAX_PROMPT,
  MAX_QUESTIONS,
  MAX_TITLE,
  assignmentState,
  cleanQuestions,
  draftProblem,
  parseHints,
  parsePoints,
  publishProblems,
  totalPoints,
  uncoveredConcepts,
  type QuestionInput,
} from "@/lib/assignments";

const NOW = new Date(Date.UTC(2026, 10, 12, 12, 0));
const hours = (n: number) => new Date(NOW.getTime() + n * 3_600_000);
const question = (over: Partial<QuestionInput> = {}): QuestionInput => ({
  id: "q1",
  type: "WRITTEN",
  prompt: "Explain recursion.",
  points: "10",
  ...over,
});

describe("assignment drafts (FR-043)", () => {
  it("needs a title of a sensible length", () => {
    assert.match(draftProblem({ title: " ", instructions: "" }) ?? "", /title/);
    assert.match(draftProblem({ title: "x".repeat(MAX_TITLE + 1), instructions: "" }) ?? "", /title/);
    assert.equal(draftProblem({ title: "Response Paper 2", instructions: "" }), null);
  });

  it("limits the length of the instructions", () => {
    assert.match(
      draftProblem({ title: "Paper", instructions: "x".repeat(4001) }) ?? "",
      /under 4000 characters/
    );
  });

  it("reads points with a dot or a comma", () => {
    assert.equal(parsePoints("10"), 10);
    assert.equal(parsePoints(" 2.5 "), 2.5);
    assert.equal(parsePoints("2,5"), 2.5);
    assert.equal(Number.isNaN(parsePoints("ten")), true);
    assert.equal(Number.isNaN(parsePoints("-3")), true);
  });

  it("keeps the questions in order and trims them", () => {
    const result = cleanQuestions([
      question({ id: "a", prompt: "  First?  ", points: "5" }),
      // FR-056: a question can name the concept it tests.
      question({ id: "b", type: "CODE", prompt: "Second?", points: "2,5", conceptId: " c1 " }),
    ]);
    assert.deepEqual(result, {
      ok: true,
      questions: [
        { id: "a", type: "WRITTEN", prompt: "First?", maxPoints: 5, hints: [], conceptId: null },
        { id: "b", type: "CODE", prompt: "Second?", maxPoints: 2.5, hints: [], conceptId: "c1" },
      ],
    });
  });

  it("reads the guiding hints one per line (FR-022)", () => {
    assert.deepEqual(parseHints("  First hint.\n\n- Second hint.\r\n2) Third hint.\n   "), [
      "First hint.",
      "Second hint.",
      "Third hint.",
    ]);
    assert.deepEqual(parseHints(""), []);
    const result = cleanQuestions([question({ hints: "Look at slide 4.\nTry n = 3." })]);
    assert.deepEqual(result.ok && result.questions[0].hints, ["Look at slide 4.", "Try n = 3."]);
    const many = cleanQuestions([
      question({ hints: Array.from({ length: MAX_HINTS + 1 }, (_, i) => `Hint ${i}`).join("\n") }),
    ]);
    assert.equal(!many.ok && /at most 5 hints/.test(many.error), true);
    const long = cleanQuestions([question({ hints: "x".repeat(MAX_HINT + 1) })]);
    assert.equal(!long.ok && /under 300 characters/.test(long.error), true);
  });

  it("drops removed questions and an empty new one", () => {
    const result = cleanQuestions([
      question({ id: "a", remove: true }),
      question({ id: "b" }),
      question({ id: null, prompt: "   " }),
    ]);
    assert.equal(result.ok && result.questions.length, 1);
    assert.equal(result.ok && result.questions[0].id, "b");
  });

  it("keeps a new question that was filled in, with default points when left empty", () => {
    const result = cleanQuestions([question({ id: null, prompt: "New one?", points: "" })]);
    assert.deepEqual(result, {
      ok: true,
      questions: [
        {
          id: null,
          type: "WRITTEN",
          prompt: "New one?",
          maxPoints: DEFAULT_POINTS,
          hints: [],
          conceptId: null,
        },
      ],
    });
  });

  it("refuses an existing question without text, a bad type and bad points", () => {
    const empty = cleanQuestions([question(), question({ id: "q2", prompt: "" })]);
    assert.equal(!empty.ok && /Question 2 has no text/.test(empty.error), true);
    const type = cleanQuestions([question({ type: "ESSAY" })]);
    assert.equal(!type.ok && /question type/.test(type.error), true);
    for (const points of ["0", "-1", "abc", "1001"]) {
      const result = cleanQuestions([question({ points })]);
      assert.equal(!result.ok && /needs points/.test(result.error), true, points);
    }
    const long = cleanQuestions([question({ prompt: "x".repeat(MAX_PROMPT + 1) })]);
    assert.equal(!long.ok && /under 2000 characters/.test(long.error), true);
  });

  it("limits the number of questions", () => {
    const many = Array.from({ length: MAX_QUESTIONS + 1 }, (_, i) => question({ id: `q${i}` }));
    const result = cleanQuestions(many);
    assert.equal(!result.ok && /at most 20 questions/.test(result.error), true);
    assert.equal(cleanQuestions(many.slice(0, MAX_QUESTIONS)).ok, true);
  });

  it("adds up the points", () => {
    assert.equal(totalPoints([{ maxPoints: 5 }, { maxPoints: 2.5 }, { maxPoints: 0.1 }]), 7.6);
    assert.equal(totalPoints([]), 0);
  });
});

describe("publishing an assignment (FR-043)", () => {
  it("needs a deadline in the future and at least one question", () => {
    assert.deepEqual(publishProblems({ dueAt: hours(24), questionCount: 1 }, NOW), []);
    assert.deepEqual(publishProblems({ dueAt: null, questionCount: 0 }, NOW), [
      "Set a submission deadline.",
      "Add at least one question.",
    ]);
    assert.deepEqual(publishProblems({ dueAt: hours(-1), questionCount: 2 }, NOW), [
      "The submission deadline must be in the future.",
    ]);
    assert.deepEqual(publishProblems({ dueAt: NOW, questionCount: 2 }, NOW), [
      "The submission deadline must be in the future.",
    ]);
  });

  it("is a draft, open until the deadline, then closed", () => {
    assert.equal(assignmentState({ status: "DRAFT", dueAt: hours(24) }, NOW), "DRAFT");
    assert.equal(assignmentState({ status: "DRAFT", dueAt: null }, NOW), "DRAFT");
    assert.equal(assignmentState({ status: "PUBLISHED", dueAt: hours(1) }, NOW), "OPEN");
    assert.equal(assignmentState({ status: "PUBLISHED", dueAt: NOW }, NOW), "CLOSED");
    assert.equal(assignmentState({ status: "PUBLISHED", dueAt: hours(-48) }, NOW), "CLOSED");
  });
});

describe("resources and concepts of an assignment (FR-044)", () => {
  const concepts = [
    { id: "realism", name: "Realism" },
    { id: "institutions", name: "Liberal institutionalism" },
  ];
  const sources = [
    { conceptId: "realism", materialId: "reading-4" },
    { conceptId: "institutions", materialId: "lecture-6" },
    { conceptId: "realism", materialId: "lecture-6" },
  ];

  it("finds the chosen concepts no chosen resource covers", () => {
    assert.deepEqual(uncoveredConcepts(concepts, ["reading-4"], sources), [concepts[1]]);
    assert.deepEqual(uncoveredConcepts(concepts, ["lecture-6"], sources), []);
    assert.deepEqual(uncoveredConcepts(concepts, [], sources), concepts);
    assert.deepEqual(uncoveredConcepts([], ["reading-4"], sources), []);
  });
});
