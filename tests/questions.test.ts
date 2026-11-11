import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { CATALOG } from "@/lib/ai/catalog";
import { mockAi } from "@/lib/ai/mock";
import { optionLetter, validateQuestionEdit, type QuestionEdit } from "@/lib/questions";

const source = {
  materialId: "m1",
  fileName: "Lecture 07 - Algorithm analysis.pdf",
  pageStart: 10,
  pageEnd: 15,
};

describe("simulated question generation (FR-012, FR-013, FR-014)", () => {
  it("covers all four formats and all three difficulty levels across a course", async () => {
    const types = new Set<string>();
    const levels = new Set<number>();
    for (const concept of CATALOG[0].concepts) {
      const questions = await mockAi.generateQuestions({ concept, sources: [source] });
      for (const q of questions) {
        types.add(q.type);
        levels.add(q.difficulty);
      }
    }
    assert.deepEqual([...types].sort(), ["CODE", "EXPLANATION", "MCQ", "SHORT"]);
    assert.deepEqual([...levels].sort(), [1, 2, 3]);
  });

  it("gives every question a source inside the concept's slide range", async () => {
    const questions = await mockAi.generateQuestions({
      concept: { name: "Nested loops", description: "" },
      sources: [source],
    });
    assert.equal(questions.length, 6);
    for (const q of questions) {
      assert.equal(q.source?.materialId, "m1");
      assert.equal(q.source!.page >= 10 && q.source!.page <= 15, true);
    }
  });

  it("writes multiple-choice questions with exactly one correct option", async () => {
    for (const course of CATALOG) {
      for (const concept of course.concepts) {
        const questions = await mockAi.generateQuestions({ concept, sources: [] });
        for (const q of questions.filter((x) => x.type === "MCQ")) {
          assert.equal(q.options.length, 3);
          assert.equal(q.options.filter((o) => o.isCorrect).length, 1, q.prompt);
        }
        for (const q of questions.filter((x) => x.type !== "MCQ")) {
          assert.equal(q.options.length, 0);
          assert.equal(q.modelAnswer.length > 10, true);
        }
      }
    }
  });

  it("writes hints that guide without containing the answer", async () => {
    for (const course of CATALOG) {
      for (const concept of course.concepts) {
        const questions = await mockAi.generateQuestions({ concept, sources: [source] });
        for (const q of questions) {
          assert.equal(q.hints.length >= 1, true);
          for (const hint of q.hints) {
            assert.equal(hint.includes(q.modelAnswer), false, `hint reveals answer: ${q.prompt}`);
            for (const option of q.options.filter((o) => o.isCorrect)) {
              assert.equal(hint.includes(option.text), false);
            }
          }
        }
      }
    }
  });

  it("still proposes editable questions for a concept it knows nothing about", async () => {
    const questions = await mockAi.generateQuestions({
      concept: { name: "Requirements elicitation", description: "Finding out what users need." },
      sources: [],
    });
    assert.deepEqual(
      questions.map((q) => [q.type, q.difficulty]),
      [
        ["SHORT", 1],
        ["EXPLANATION", 2],
        ["EXPLANATION", 3],
      ]
    );
    assert.equal(questions[0].source, null);
    assert.equal(questions[0].modelAnswer, "Finding out what users need.");
  });
});

describe("question editing rules (FR-015)", () => {
  const base: QuestionEdit = {
    prompt: "Which statement is correct?",
    difficulty: 2,
    modelAnswer: "",
    explanation: "",
    options: [
      { text: "A", isCorrect: true },
      { text: "B", isCorrect: false },
    ],
    hints: [],
  };

  it("accepts a well-formed multiple-choice question", () => {
    assert.equal(validateQuestionEdit("MCQ", base), null);
  });

  it("requires exactly one correct option", () => {
    const none = { ...base, options: base.options.map((o) => ({ ...o, isCorrect: false })) };
    const two = { ...base, options: base.options.map((o) => ({ ...o, isCorrect: true })) };
    assert.match(validateQuestionEdit("MCQ", none)!, /exactly one/);
    assert.match(validateQuestionEdit("MCQ", two)!, /exactly one/);
    assert.match(validateQuestionEdit("MCQ", { ...base, options: [base.options[0]] })!, /two options/);
  });

  it("requires a model answer for written formats and a difficulty of 1 to 3", () => {
    assert.match(validateQuestionEdit("EXPLANATION", { ...base, options: [] })!, /correct answer/);
    assert.equal(
      validateQuestionEdit("EXPLANATION", { ...base, options: [], modelAnswer: "Costs multiply." }),
      null
    );
    assert.match(validateQuestionEdit("MCQ", { ...base, difficulty: 4 })!, /difficulty/);
    assert.match(validateQuestionEdit("MCQ", { ...base, prompt: "?" })!, /question/);
  });

  it("letters options A, B, C", () => {
    assert.deepEqual([0, 1, 2].map(optionLetter), ["A", "B", "C"]);
  });
});
