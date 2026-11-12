import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import { CRITERIA_CLOSING, CRITERIA_FOLLOW_UP } from "@/lib/ai/criteria";
import { mockAi } from "@/lib/ai/mock";
import type { CriterionInput } from "@/lib/criteria";
import { db } from "@/lib/db";
import { createAssignment, saveAssignment, type AssignmentInput } from "@/server/assignments";
import {
  continueCriteriaChat,
  criteriaSummary,
  getCriteria,
  saveRubric,
  sendCriteriaMessage,
  startCriteriaChat,
} from "@/server/criteria";
import { HASSAN, LEILA, demoCourse, demoUser, disconnect } from "./helpers";

/** Assignments created by this test start with this marker and are deleted afterwards. */
const MARK = "ZZT";
const RUBRIC: CriterionInput[] = [
  { name: "Concept accuracy", weight: "50", description: "Both theories are explained." },
  { name: "Evidence", weight: "30", description: "" },
  { name: "Writing", weight: "20", description: "" },
];

describe("grading criteria chat and approved rubric (FR-045, FR-046, FR-047 · NFR-13)", () => {
  let leilaId = "";
  let hassanId = "";
  let irId = "";
  let irSection = "";
  let introId = "";
  let realismId = "";
  let institutionsId = "";
  let dilemmaId = "";

  const details = (conceptIds: string[]): AssignmentInput => ({
    title: `${MARK} Criteria paper`,
    instructions: "",
    dueAt: null,
    sectionId: irSection,
    questions: [{ id: null, type: "WRITTEN", prompt: "Compare the two theories.", points: "20" }],
    materialIds: [],
    conceptIds,
  });

  /** A draft in IR 1301 linked to Realism and Liberal institutionalism. */
  async function draft() {
    const created = await createAssignment(irId, leilaId, { title: `${MARK} Criteria paper` });
    assert.equal(created.ok, true);
    const id = created.ok ? created.assignmentId : "";
    assert.equal((await saveAssignment(irId, id, details([realismId, institutionsId]))).ok, true);
    return id;
  }

  const messagesOf = (assignmentId: string) =>
    db.criteriaMessage.findMany({ where: { assignmentId }, orderBy: { seq: "asc" } });

  before(async () => {
    [leilaId, hassanId] = await Promise.all(
      [LEILA, HASSAN].map(async (email) => (await demoUser(email)).id)
    );
    const ir = await demoCourse("IR 1301");
    irId = ir.id;
    irSection = ir.sections[0].id;
    introId = (await demoCourse("CSC 1401")).id;
    const concept = async (name: string) =>
      (await db.concept.findFirstOrThrow({ where: { courseId: irId, name } })).id;
    realismId = await concept("Realism");
    institutionsId = await concept("Liberal institutionalism");
    dilemmaId = await concept("Security dilemma");
    // Leftovers of an interrupted run.
    await db.assignment.deleteMany({ where: { title: { startsWith: MARK } } });
  });

  after(async () => {
    await db.assignment.deleteMany({ where: { title: { startsWith: MARK } } });
    await disconnect();
  });

  it("starts one saved conversation with Schola's first question (FR-045)", async () => {
    const id = await draft();
    assert.equal((await getCriteria(leilaId, id))!.messages.length, 0);
    assert.equal((await startCriteriaChat(irId, id)).ok, true);
    // Starting again does not ask the question twice.
    assert.equal((await startCriteriaChat(irId, id)).ok, true);
    const messages = await messagesOf(id);
    assert.equal(messages.length, 1);
    assert.equal(messages[0].author, "SCHOLA");
    assert.equal(messages[0].authorId, null);
    assert.match(messages[0].text, /^Which concepts must a strong answer contain\?/);
    assert.match(messages[0].text, /Realism and Liberal institutionalism/);
  });

  it("saves each answer and asks the next question, in order (FR-045, FR-047)", async () => {
    const id = await draft();
    const early = await sendCriteriaMessage(irId, id, leilaId, "Too early");
    assert.deepEqual(early, { ok: false, error: "Start the conversation first." });
    await startCriteriaChat(irId, id);
    const empty = await sendCriteriaMessage(irId, id, leilaId, "   ");
    assert.equal(!empty.ok && /Write your answer/.test(empty.error), true);

    const answers = [
      "  Contrast realism and liberal institutionalism.  ",
      "Use assigned readings and one counterargument.",
      "Describing only one theory.",
      "Writing counts 10%.",
      "Also cite the page.",
    ];
    for (const answer of answers) {
      assert.deepEqual(await sendCriteriaMessage(irId, id, leilaId, answer), {
        ok: true,
        message: "Answer saved.",
      });
    }
    const messages = await messagesOf(id);
    assert.equal(messages.length, 11);
    assert.deepEqual(
      messages.map((m) => m.author),
      Array.from({ length: 11 }, (_, i) => (i % 2 === 0 ? "SCHOLA" : "INSTRUCTOR"))
    );
    // The instructor's answers are stored as written (trimmed), with who wrote them.
    assert.deepEqual(
      messages.filter((m) => m.author === "INSTRUCTOR").map((m) => m.text),
      answers.map((a) => a.trim())
    );
    assert.equal(messages.filter((m) => m.author === "INSTRUCTOR").every((m) => m.authorId === leilaId), true);
    assert.equal(messages[2].text, "What evidence or counterargument is expected?");
    assert.equal(messages[8].text, CRITERIA_CLOSING);
    assert.equal(messages[10].text, CRITERIA_FOLLOW_UP);

    const view = (await getCriteria(leilaId, id))!;
    assert.equal(view.messages.length, 11);
    assert.equal(view.messages[1].authorName, "Dr. Leila Benali");
    assert.equal(view.messages[0].authorName, "Schola");
    assert.equal(view.answers, 5);
    assert.equal(view.awaitingSchola, false);
    // The proposal is built from the answers and is not stored by itself.
    assert.deepEqual(
      view.proposal.criteria.map((c) => [c.name, c.weight]),
      [
        ["Concept accuracy", 40],
        ["Evidence from sources", 30],
        ["Counterargument", 20],
        ["Writing and clarity", 10],
      ]
    );
    assert.deepEqual([...view.proposal.requiredConceptIds].sort(), [realismId, institutionsId].sort());
    assert.equal(view.state, "NONE");
    assert.deepEqual(view.rubric, []);
  });

  it("keeps a confirmed answer even when Schola cannot reply (NFR-13)", async () => {
    const id = await draft();
    await startCriteriaChat(irId, id);
    const original = mockAi.nextCriteriaQuestion;
    const consoleError = console.error;
    mockAi.nextCriteriaQuestion = async () => {
      throw new Error("simulated disconnect");
    };
    console.error = () => {};
    const result = await (async () => {
      try {
        return await sendCriteriaMessage(irId, id, leilaId, "Saved before the connection dropped.");
      } finally {
        mockAi.nextCriteriaQuestion = original;
        console.error = consoleError;
      }
    })();
    assert.equal(result.ok && /Your answer is saved/.test(result.message), true);
    let messages = await messagesOf(id);
    assert.deepEqual(
      messages.map((m) => [m.author, m.text]),
      [
        ["SCHOLA", messages[0].text],
        ["INSTRUCTOR", "Saved before the connection dropped."],
      ]
    );
    assert.equal((await getCriteria(leilaId, id))!.awaitingSchola, true);

    // Schola picks the conversation up where it stopped.
    assert.equal((await continueCriteriaChat(irId, id)).ok, true);
    messages = await messagesOf(id);
    assert.equal(messages.length, 3);
    assert.equal(messages[2].text, "What evidence or counterargument is expected?");
    const waiting = await continueCriteriaChat(irId, id);
    assert.deepEqual(waiting, { ok: false, error: "Schola is waiting for your answer." });
    assert.equal((await messagesOf(id)).length, 3);
  });

  it("stores the approved rubric and the required concepts (FR-046)", async () => {
    const id = await draft();
    await startCriteriaChat(irId, id);
    await sendCriteriaMessage(irId, id, leilaId, "Contrast realism and liberal institutionalism.");

    const sum = await saveRubric(irId, id, leilaId, {
      criteria: [RUBRIC[0], RUBRIC[1]],
      requiredConceptIds: [],
    });
    assert.equal(!sum.ok && /add up to 80%/.test(sum.error), true);
    const foreign = await saveRubric(irId, id, leilaId, {
      criteria: RUBRIC,
      requiredConceptIds: [dilemmaId],
    });
    assert.equal(!foreign.ok && /among the concepts of this assignment/.test(foreign.error), true);
    assert.equal((await getCriteria(leilaId, id))!.state, "NONE");

    const saved = await saveRubric(irId, id, leilaId, {
      criteria: RUBRIC,
      requiredConceptIds: [realismId],
    });
    assert.equal(saved.ok && /Rubric approved: 3 criteria, 1 required concept\./.test(saved.message), true);
    let view = (await getCriteria(leilaId, id))!;
    assert.equal(view.state, "APPROVED");
    assert.equal(view.approvedBy, "Dr. Leila Benali");
    assert.deepEqual(view.rubric, [
      { name: "Concept accuracy", description: "Both theories are explained.", weight: 50 },
      { name: "Evidence", description: "", weight: 30 },
      { name: "Writing", description: "", weight: 20 },
    ]);
    assert.deepEqual(
      view.concepts.map((c) => [c.name, c.required]),
      [
        ["Realism", true],
        ["Liberal institutionalism", false],
      ]
    );
    const summary = await criteriaSummary(id);
    assert.equal(summary.started, true);
    assert.notEqual(summary.approvedAt, null);
    assert.deepEqual(summary.criteria.map((c) => c.weight), [50, 30, 20]);
    assert.deepEqual(summary.requiredConcepts, ["Realism"]);

    // Approving again replaces the rubric; the conversation is untouched (FR-047).
    const before = await messagesOf(id);
    await saveRubric(irId, id, leilaId, {
      criteria: [{ name: "Everything", weight: "100", description: "" }],
      requiredConceptIds: [realismId, institutionsId],
    });
    view = (await getCriteria(leilaId, id))!;
    assert.deepEqual(view.rubric.map((c) => [c.name, c.weight]), [["Everything", 100]]);
    assert.equal(view.concepts.every((c) => c.required), true);
    assert.deepEqual(await messagesOf(id), before);

    // A later answer marks the rubric as approved before it; the rubric itself stays.
    await sendCriteriaMessage(irId, id, leilaId, "One more requirement.");
    view = (await getCriteria(leilaId, id))!;
    assert.equal(view.state, "OUTDATED");
    assert.deepEqual(view.rubric.map((c) => c.name), ["Everything"]);
    assert.equal(view.messages.length, before.length + 2);
  });

  it("keeps the required mark when the draft is saved again", async () => {
    const id = await draft();
    await saveRubric(irId, id, leilaId, { criteria: RUBRIC, requiredConceptIds: [realismId] });
    // Same concepts plus one: Realism stays required.
    await saveAssignment(irId, id, details([realismId, institutionsId, dilemmaId]));
    let links = await db.assignmentConcept.findMany({ where: { assignmentId: id } });
    assert.deepEqual(
      links.filter((l) => l.required).map((l) => l.conceptId),
      [realismId]
    );
    assert.equal(links.length, 3);
    // Dropping the concept from the assignment drops its mark with it.
    await saveAssignment(irId, id, details([institutionsId]));
    links = await db.assignmentConcept.findMany({ where: { assignmentId: id } });
    assert.deepEqual(
      links.map((l) => [l.conceptId, l.required]),
      [[institutionsId, false]]
    );
    assert.deepEqual((await criteriaSummary(id)).requiredConcepts, []);
  });

  it("is closed to instructors of other courses (NFR-08)", async () => {
    const id = await draft();
    await startCriteriaChat(irId, id);
    assert.equal(await getCriteria(hassanId, id), null);
    // Through a course the assignment does not belong to, nothing is found or written.
    const wrong = { ok: false, error: "Assignment not found." };
    assert.deepEqual(await startCriteriaChat(introId, id), wrong);
    assert.deepEqual(await sendCriteriaMessage(introId, id, hassanId, "Hijack"), wrong);
    assert.deepEqual(await continueCriteriaChat(introId, id), wrong);
    assert.deepEqual(
      await saveRubric(introId, id, hassanId, { criteria: RUBRIC, requiredConceptIds: [] }),
      wrong
    );
    assert.equal((await messagesOf(id)).length, 1);
    assert.equal((await getCriteria(leilaId, id))!.state, "NONE");
  });

  it("has the seeded conversations and rubrics", async () => {
    const byTitle = async (title: string) =>
      (await db.assignment.findFirstOrThrow({ where: { title }, select: { id: true } })).id;
    const paper = (await getCriteria(leilaId, await byTitle("Response Paper 2")))!;
    assert.equal(paper.messages.length, 9);
    assert.equal(paper.messages[3].text, "Use assigned readings and one counterargument.");
    assert.equal(paper.messages[8].text, CRITERIA_CLOSING);
    assert.equal(paper.state, "APPROVED");
    assert.deepEqual(
      paper.rubric.map((c) => [c.name, c.weight]),
      [
        ["Concept accuracy", 40],
        ["Evidence from sources", 30],
        ["Counterargument", 20],
        ["Writing and clarity", 10],
      ]
    );
    assert.equal(paper.concepts.every((c) => c.required), true);

    const problemSet = (await getCriteria(leilaId, await byTitle("Problem Set 3")))!;
    assert.equal(problemSet.state, "APPROVED");
    assert.equal(problemSet.rubric.reduce((sum, c) => sum + c.weight, 0), 100);
    assert.deepEqual(
      problemSet.concepts.filter((c) => c.required).map((c) => c.name),
      ["Time complexity", "Nested loops", "Recursion"]
    );

    // Only started: Schola's first question, nothing approved.
    const cafeId = await byTitle("Café case study");
    assert.equal(await getCriteria(leilaId, cafeId) !== null, true);
    const cafe = (await getCriteria(hassanId, cafeId))!;
    assert.equal(cafe.messages.length, 1);
    assert.equal(cafe.awaitingSchola, false);
    assert.equal(cafe.state, "NONE");
    assert.deepEqual(cafe.rubric, []);
  });
});
