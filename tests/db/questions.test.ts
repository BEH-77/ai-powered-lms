import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import { db } from "@/lib/db";
import { addConcept, publishConcepts } from "@/server/concepts";
import { createCourse } from "@/server/course-setup";
import {
  countQuestionsByStatus,
  generateForConcept,
  getQuestion,
  listQuestions,
  reviewQuestion,
  updateQuestion,
} from "@/server/questions";
import { LEILA, cleanUpTestData, demoCourse, demoUser, disconnect } from "./helpers";

describe("question generation and review queue (FR-013, FR-015)", () => {
  let courseId = "";
  let conceptId = "";
  let leilaId = "";

  before(async () => {
    await cleanUpTestData();
    leilaId = (await demoUser(LEILA)).id;
    const created = await createCourse(leilaId, {
      code: "ZZT 3003",
      title: "Question test course",
      term: "Fall 2026",
      sections: ["Section A"],
    });
    assert.equal(created.ok, true);
    if (!created.ok) return;
    courseId = created.courseId;
    // A concept the simulated AI knows, so it produces all six questions.
    await addConcept(courseId, { name: "Recursion", description: "" });
    conceptId = (await db.concept.findFirstOrThrow({ where: { courseId } })).id;
  });

  after(async () => {
    await cleanUpTestData();
    await disconnect();
  });

  it("only generates for published concepts", async () => {
    assert.equal((await generateForConcept(courseId, conceptId)).ok, false);
    await publishConcepts(courseId);
    const result = await generateForConcept(courseId, conceptId);
    assert.equal(result.ok, true);
    assert.deepEqual(await countQuestionsByStatus(courseId), {
      PROPOSED: 6,
      APPROVED: 0,
      REJECTED: 0,
    });
    // Asking again does not duplicate the same questions.
    assert.equal((await generateForConcept(courseId, conceptId)).ok, false);
  });

  it("approving a question approves its hints; rejecting withdraws them", async () => {
    const [first, second] = await listQuestions(courseId, "PROPOSED");
    assert.equal((await reviewQuestion(courseId, first.id, leilaId, "APPROVED")).ok, true);
    assert.equal((await reviewQuestion(courseId, second.id, leilaId, "REJECTED")).ok, true);

    const approved = await getQuestion(courseId, first.id);
    assert.equal(approved?.status, "APPROVED");
    assert.equal(approved?.hints.every((h) => h.status === "APPROVED"), true);
    const rejected = await getQuestion(courseId, second.id);
    assert.equal(rejected?.status, "REJECTED");
    assert.equal(rejected?.hints.every((h) => h.status === "PROPOSED"), true);
    assert.deepEqual(await countQuestionsByStatus(courseId), {
      PROPOSED: 4,
      APPROVED: 1,
      REJECTED: 1,
    });
  });

  it("saves an instructor's edit of a multiple-choice question", async () => {
    const mcq = (await listQuestions(courseId, "APPROVED")).find((q) => q.type === "MCQ")!;
    const bad = await updateQuestion(courseId, mcq.id, {
      prompt: "Which statement about recursion is true?",
      difficulty: 2,
      modelAnswer: "",
      explanation: "",
      options: [
        { text: "It needs a base case.", isCorrect: false },
        { text: "It never ends.", isCorrect: false },
      ],
      hints: [],
    });
    assert.equal(bad.ok, false);

    const good = await updateQuestion(courseId, mcq.id, {
      prompt: "Which statement about recursion is true?",
      difficulty: 2,
      modelAnswer: "",
      explanation: "A base case stops the calls.",
      options: [
        { text: "It needs a base case.", isCorrect: true },
        { text: "It never ends.", isCorrect: false },
      ],
      hints: ["What stops the calls?", "  "],
    });
    assert.equal(good.ok, true);
    const saved = await getQuestion(courseId, mcq.id);
    assert.equal(saved?.prompt, "Which statement about recursion is true?");
    assert.equal(saved?.difficulty, 2);
    assert.deepEqual(
      saved?.options.map((o) => [o.text, o.isCorrect]),
      [
        ["It needs a base case.", true],
        ["It never ends.", false],
      ]
    );
    assert.equal(saved?.modelAnswer, "It needs a base case.");
    // The question was already approved, so its edited hint stays visible.
    assert.deepEqual(
      saved?.hints.map((h) => [h.text, h.status]),
      [["What stops the calls?", "APPROVED"]]
    );
  });

  it("cannot review or read a question through another course", async () => {
    const other = await demoCourse("CSC 2302");
    const [question] = await listQuestions(courseId, "PROPOSED");
    assert.equal(await getQuestion(other.id, question.id), null);
    assert.equal((await reviewQuestion(other.id, question.id, leilaId, "APPROVED")).ok, false);
  });
});

describe("seeded question bank", () => {
  after(disconnect);

  it("has approved questions at every difficulty for each demo concept, each with a source", async () => {
    const concepts = await db.concept.findMany({
      where: { id: { startsWith: "seed-concept-" } },
      select: {
        name: true,
        questions: {
          where: { status: "APPROVED" },
          select: { difficulty: true, materialId: true, sourcePage: true },
        },
      },
    });
    assert.equal(concepts.length, 20);
    for (const concept of concepts) {
      const levels = new Set(concept.questions.map((q) => q.difficulty));
      assert.deepEqual([...levels].sort(), [1, 2, 3], concept.name);
      for (const q of concept.questions) {
        assert.notEqual(q.materialId, null, concept.name);
        assert.notEqual(q.sourcePage, null, concept.name);
      }
    }
  });
});
