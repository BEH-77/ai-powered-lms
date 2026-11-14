import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { catalogConcept } from "@/lib/ai/catalog";
import { asksForSolution, codeTokens, helpIntent } from "@/lib/ai/guidance";
import { mockAi } from "@/lib/ai/mock";
import { masteryAfterPractice } from "@/lib/mastery-rules";
import {
  DOWN_AFTER,
  MAX_TRIES,
  PRACTICE_LENGTH,
  UP_AFTER,
  checkWrittenAnswer,
  evaluateAnswer,
  isDone,
  levelAfter,
  planPractice,
  startLevelFor,
} from "@/lib/practice";

const pool = [
  { id: "q3", difficulty: 2 },
  { id: "q1", difficulty: 1 },
  { id: "q5", difficulty: 3 },
  { id: "q2", difficulty: 1 },
  { id: "q4", difficulty: 2 },
];
const right = (questionId: string) => ({ questionId, isCorrect: true });
const wrong = (questionId: string) => ({ questionId, isCorrect: false });

describe("practice session plan", () => {
  it("starts with the easiest question", () => {
    assert.deepEqual(planPractice(pool, []), { total: 5, done: 0, currentId: "q1", level: 1 });
  });

  it("keeps a question open for a second try after a wrong answer", () => {
    const plan = planPractice(pool, [wrong("q1")]);
    assert.equal(plan.currentId, "q1");
    assert.equal(plan.done, 0);
    assert.equal(isDone("q1", [wrong("q1")]), false);
  });

  it(`moves on after a correct answer or ${MAX_TRIES} tries`, () => {
    assert.equal(planPractice(pool, [right("q1")]).currentId, "q2");
    const twice = [wrong("q1"), wrong("q1")];
    assert.equal(isDone("q1", twice), true);
    assert.deepEqual(planPractice(pool, twice), { total: 5, done: 1, currentId: "q2", level: 1 });
  });

  it("finishes when every question was asked", () => {
    const all = ["q1", "q2", "q3", "q4", "q5"].map(right);
    assert.deepEqual(planPractice(pool, all), { total: 5, done: 5, currentId: null, level: 2 });
  });

  it(`asks at most ${PRACTICE_LENGTH} questions per session`, () => {
    const many = Array.from({ length: 12 }, (_, i) => ({ id: `m${String(i).padStart(2, "0")}`, difficulty: 1 }));
    assert.equal(planPractice(many, []).total, PRACTICE_LENGTH);
    const answered = many.slice(0, PRACTICE_LENGTH).map((q) => right(q.id));
    assert.equal(planPractice(many, answered).currentId, null);
  });

  it("has nothing to ask when the concept has no approved question", () => {
    assert.deepEqual(planPractice([], []), { total: 0, done: 0, currentId: null, level: 1 });
  });
});

describe("adaptive difficulty (FR-027)", () => {
  const yes = { isCorrect: true };
  const no = { isCorrect: false };

  it(`goes up one level after ${UP_AFTER} correct answers in a row`, () => {
    assert.equal(levelAfter(1, [yes, yes]), 1);
    assert.equal(levelAfter(1, [yes, yes, yes]), 2);
    // The streak starts again after it moved the level.
    assert.equal(levelAfter(1, [yes, yes, yes, yes, yes]), 2);
    assert.equal(levelAfter(1, [yes, yes, yes, yes, yes, yes]), 3);
  });

  it(`goes down one level after ${DOWN_AFTER} incorrect answers in a row`, () => {
    assert.equal(levelAfter(3, [no]), 3);
    assert.equal(levelAfter(3, [no, no]), 2);
    assert.equal(levelAfter(3, [no, no, no, no]), 1);
  });

  it("only counts answers in a row", () => {
    assert.equal(levelAfter(1, [yes, yes, no, yes, yes]), 1);
    assert.equal(levelAfter(2, [no, yes, no, yes, no]), 2);
  });

  it("stays within the three levels", () => {
    assert.equal(levelAfter(3, Array(9).fill(yes)), 3);
    assert.equal(levelAfter(1, Array(8).fill(no)), 1);
  });

  it("starts where the student's mastery is", () => {
    assert.equal(startLevelFor(null), 1);
    assert.equal(startLevelFor(35), 1);
    assert.equal(startLevelFor(60), 2);
    assert.equal(startLevelFor(79), 2);
    assert.equal(startLevelFor(80), 3);
  });

  it("asks the next question at the current level", () => {
    // Three correct answers on level 1 and 2 questions → level 2.
    const three = [right("q1"), right("q2"), right("q3")];
    const plan = planPractice(pool, three);
    assert.equal(plan.level, 2);
    assert.equal(plan.currentId, "q4");
    // Starting at level 3 the hardest question comes first, then the nearest ones.
    assert.equal(planPractice(pool, [], 3).currentId, "q5");
    assert.equal(planPractice(pool, [right("q5")], 3).currentId, "q3");
    // Two wrong answers in a row at level 2 → back to level 1.
    const down = planPractice(pool, [wrong("q3"), wrong("q3")], 2);
    assert.equal(down.level, 1);
    assert.equal(down.currentId, "q1");
  });

  it("falls back to the nearest level when the current one has no question left", () => {
    const easyOnly = [
      { id: "a", difficulty: 1 },
      { id: "b", difficulty: 1 },
    ];
    assert.equal(planPractice(easyOnly, [], 3).currentId, "a");
  });
});

describe("mastery after a practice answer (FR-028)", () => {
  it("stays between 0 and 100", () => {
    for (const previous of [null, 0, 50, 100]) {
      for (const score of [0, 50, 100]) {
        for (const difficulty of [1, 2, 3]) {
          for (const isCorrect of [true, false]) {
            const value = masteryAfterPractice(previous, { isCorrect, score, difficulty });
            assert.equal(value >= 0 && value <= 100 && Number.isInteger(value), true);
          }
        }
      }
    }
  });

  it("raises mastery after a correct answer, more so on harder questions", () => {
    const easy = masteryAfterPractice(40, { isCorrect: true, score: 100, difficulty: 1 });
    const hard = masteryAfterPractice(40, { isCorrect: true, score: 100, difficulty: 3 });
    assert.equal(easy > 40, true);
    assert.equal(hard > easy, true);
  });

  it("never lowers mastery for a correct answer, nor raises it for an incorrect one", () => {
    assert.equal(masteryAfterPractice(90, { isCorrect: true, score: 100, difficulty: 1 }), 90);
    assert.equal(masteryAfterPractice(10, { isCorrect: false, score: 55, difficulty: 3 }), 10);
    assert.equal(masteryAfterPractice(70, { isCorrect: false, score: 0, difficulty: 2 }) < 70, true);
  });

  it("uses the answer alone when the concept was never rated", () => {
    assert.equal(masteryAfterPractice(null, { isCorrect: true, score: 100, difficulty: 2 }), 85);
  });
});

describe("evaluating practice answers (FR-012, FR-023)", () => {
  const recursion = catalogConcept("Recursion")!;
  const base = { conceptName: "Recursion", sourceLabel: "Lecture 09 - Recursion and trees, slide 4" };

  it("marks a multiple-choice answer by the chosen option", async () => {
    const question = { ...base, type: "MCQ" as const, modelAnswer: recursion.keyPoints[0] };
    const good = await evaluateAnswer(mockAi, question, {
      text: recursion.keyPoints[0],
      chosenOption: { text: recursion.keyPoints[0], isCorrect: true },
    });
    assert.deepEqual(good, { isCorrect: true, score: 100, feedback: "Correct." });

    const bad = await evaluateAnswer(mockAi, question, {
      text: recursion.pitfalls[0],
      chosenOption: { text: recursion.pitfalls[0], isCorrect: false },
    });
    assert.equal(bad.isCorrect, false);
    assert.equal(bad.score, 0);
  });

  it("adds a guiding question after a wrong answer, without the solution (FR-023)", async () => {
    const question = { ...base, type: "MCQ" as const, modelAnswer: recursion.keyPoints[0] };
    const bad = await evaluateAnswer(mockAi, question, {
      text: recursion.pitfalls[0],
      chosenOption: { text: recursion.pitfalls[0], isCorrect: false },
    });
    assert.match(bad.feedback, /\?/);
    assert.match(bad.feedback, /Lecture 09/);
    assert.equal(bad.feedback.includes(recursion.keyPoints[0]), false);
  });

  it("accepts a short answer that has the key terms and rejects one that does not", async () => {
    const question = { ...base, type: "SHORT" as const, modelAnswer: recursion.description };
    const good = await evaluateAnswer(mockAi, question, { text: recursion.description });
    assert.equal(good.isCorrect, true);
    const bad = await evaluateAnswer(mockAi, question, { text: "It is a kind of loop." });
    assert.equal(bad.isCorrect, false);
    assert.match(bad.feedback, /\?/);
  });

  it("rates code by the names and keywords it uses", async () => {
    const question = { ...base, type: "CODE" as const, modelAnswer: recursion.challenge.modelAnswer };
    const good = await evaluateAnswer(mockAi, question, {
      text: "int factorial(int n) {\n  if (n == 0) return 1;\n  return n * factorial(n - 1);\n}",
    });
    assert.equal(good.isCorrect, true);
    const bad = await evaluateAnswer(mockAi, question, { text: "I would use a loop" });
    assert.equal(bad.isCorrect, false);
  });

  it("checks the length of written answers", () => {
    assert.notEqual(checkWrittenAnswer("SHORT", "   "), null);
    assert.notEqual(checkWrittenAnswer("SHORT", "word ".repeat(81)), null);
    assert.equal(checkWrittenAnswer("EXPLANATION", "word ".repeat(300)), null);
    assert.notEqual(checkWrittenAnswer("EXPLANATION", "word ".repeat(301)), null);
  });

  it("reads identifiers out of code", () => {
    assert.deepEqual(codeTokens("int max(int a, int b) { return a; }"), ["int", "max", "return"]);
  });
});

describe("Ask Schola guidance (FR-022, FR-024)", () => {
  const ask = (message: string, graded = false) =>
    mockAi.guide({ message, conceptName: "Recursion", sourceLabel: "Lecture 09, slide 4", graded });

  it("recognises requests for the finished answer", () => {
    for (const message of [
      "Just give me the answer",
      "What is the answer?",
      "what's the correct answer",
      "Can you solve this for me?",
      "Write the code for me",
      "which option is right",
      "Please write my essay",
      "Is it B?",
    ]) {
      assert.equal(asksForSolution(message), true, message);
    }
  });

  it("does not mistake a request for help for a request for the answer", () => {
    for (const message of [
      "What is the first step?",
      "Which definition applies?",
      "Is my answer right?",
      "Can you give me an example?",
      "I am stuck, where do I start?",
      "What does base case mean?",
    ]) {
      assert.equal(asksForSolution(message), false, message);
    }
  });

  it("refuses to produce a solution and offers guidance instead", async () => {
    const practice = await ask("Just give me the answer");
    assert.equal(practice.refused, true);
    assert.match(practice.text, /way in/);

    const graded = await ask("Write the code for me", true);
    assert.equal(graded.refused, true);
    assert.match(graded.text, /graded work/);
    assert.match(graded.text, /your own/);
  });

  it("answers the suggested prompts with where to look, not with the answer", async () => {
    const recursion = catalogConcept("Recursion")!;
    const first = await ask("What is the first step?");
    assert.equal(first.refused, false);
    assert.match(first.text, /Lecture 09, slide 4/);

    const definition = await ask("Which definition applies?");
    assert.equal(definition.refused, false);
    assert.match(definition.text, /recursion/);
    assert.equal(definition.text.includes(recursion.description), false);
    assert.equal(helpIntent("Which definition applies?"), "DEFINITION");
  });
});
