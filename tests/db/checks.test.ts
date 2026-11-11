import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import { db } from "@/lib/db";
import { ratingFor } from "@/lib/rating";
import { checkableConcepts, getCheck, startCheck, submitCheckAnswer } from "@/server/checks";
import { currentMastery } from "@/server/mastery";
import { AMINE, SARA, demoCourse, demoUser, disconnect } from "./helpers";

describe("understanding check (FR-016, FR-017, FR-018)", () => {
  let amineId = "";
  let saraId = "";
  let courseId = "";
  let conceptIds: string[] = [];
  const sessionIds: string[] = [];
  let startedAt = new Date();

  before(async () => {
    startedAt = new Date();
    amineId = (await demoUser(AMINE)).id;
    saraId = (await demoUser(SARA)).id;
    courseId = (await demoCourse("CSC 2302")).id;
  });

  after(async () => {
    // Remove only what this test created: its sessions and the mastery rows it added.
    await db.practiceSession.deleteMany({ where: { id: { in: sessionIds } } });
    await db.masteryRecord.deleteMany({
      where: { studentId: amineId, source: "CHECK", recordedAt: { gte: startedAt } },
    });
    await disconnect();
  });

  it("offers the published concepts of the course", async () => {
    const concepts = await checkableConcepts(amineId, courseId);
    assert.equal(concepts.length, 5);
    assert.equal(concepts.every((c) => c.available), true);
    conceptIds = [
      concepts.find((c) => c.name === "Nested loops")!.id,
      concepts.find((c) => c.name === "Recursion")!.id,
    ];
  });

  it("requires at least one concept, from this course", async () => {
    assert.equal((await startCheck(amineId, courseId, [])).ok, false);
    const irConcept = await db.concept.findFirstOrThrow({ where: { name: "Realism" } });
    assert.equal((await startCheck(amineId, courseId, [irConcept.id])).ok, false);
  });

  it("asks one free-text explanation question per selected concept", async () => {
    const started = await startCheck(amineId, courseId, conceptIds);
    assert.equal(started.ok, true);
    if (!started.ok) return;
    sessionIds.push(started.sessionId);

    const check = await getCheck(amineId, started.sessionId);
    assert.equal(check?.items.length, 2);
    assert.equal(check?.current, 0);
    const questions = await db.question.findMany({
      where: { id: { in: check!.items.map((i) => i.question.id) } },
      select: { type: true, status: true },
    });
    assert.equal(questions.every((q) => q.type === "EXPLANATION" && q.status === "APPROVED"), true);
    assert.notEqual(check?.items[0].question.sourceLabel, null);
  });

  it("rates each answer, records mastery and finishes after the last one", async () => {
    const sessionId = sessionIds[0];
    const before = await currentMastery(amineId, conceptIds);

    assert.equal((await submitCheckAnswer(amineId, sessionId, "  ")).ok, false);
    assert.equal((await submitCheckAnswer(amineId, sessionId, "word ".repeat(301))).ok, false);

    const weak = await submitCheckAnswer(
      amineId,
      sessionId,
      "When there are two loops I just add the cost of each one, so it is n plus n."
    );
    assert.equal(weak.ok, true);
    let check = await getCheck(amineId, sessionId);
    assert.equal(check?.current, 1);
    assert.equal(ratingFor(check!.items[0].attempt!.score), "WEAK");
    assert.match(check!.items[0].attempt!.feedback, /^Weak/);

    const strong = await submitCheckAnswer(
      amineId,
      sessionId,
      "Recursion solves a problem by having a function call itself on a smaller input until it reaches a base case that is answered directly. Every recursive function needs a base case that stops the calls, and each recursive call must move the input closer to that base case."
    );
    assert.equal(strong.ok, true);
    check = await getCheck(amineId, sessionId);
    assert.equal(check?.finished, true);
    assert.equal(ratingFor(check!.items[1].attempt!.score), "STRONG");

    const after = await currentMastery(amineId, conceptIds);
    assert.equal(after.get(conceptIds[0])! < before.get(conceptIds[0])!, true);
    assert.equal(after.get(conceptIds[1])! > before.get(conceptIds[1])!, true);

    // A finished check accepts no further answers.
    assert.equal((await submitCheckAnswer(amineId, sessionId, "one more answer here")).ok, false);
  });

  it("keeps a check private to the student who took it (NFR-07)", async () => {
    const sessionId = sessionIds[0];
    assert.equal(await getCheck(saraId, sessionId), null);
    assert.equal(
      (await submitCheckAnswer(saraId, sessionId, "trying to answer for someone else")).ok,
      false
    );
  });
});
