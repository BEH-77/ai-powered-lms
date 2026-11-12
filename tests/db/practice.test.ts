import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import { db } from "@/lib/db";
import { ratingFor } from "@/lib/rating";
import { currentMastery } from "@/server/mastery";
import {
  askSchola,
  endPractice,
  getAnswerReview,
  getPractice,
  practiceOverview,
  requestHint,
  startPractice,
  submitPracticeAnswer,
} from "@/server/practice";
import { AMINE, SARA, demoCourse, demoUser, disconnect } from "./helpers";

describe("practice with hints, guidance and adaptive difficulty (FR-012, FR-014, FR-022 – FR-028)", () => {
  let amineId = "";
  let saraId = "";
  let courseId = "";
  let conceptId = "";
  let sessionId = "";
  const sessionIds: string[] = [];
  let startedAt = new Date();

  before(async () => {
    startedAt = new Date();
    amineId = (await demoUser(AMINE)).id;
    saraId = (await demoUser(SARA)).id;
    courseId = (await demoCourse("CSC 2302")).id;
    conceptId = (await db.concept.findFirstOrThrow({ where: { courseId, name: "Recursion" } })).id;
    // Leftovers of an interrupted run would be continued instead of started.
    await db.practiceSession.deleteMany({
      where: { studentId: amineId, kind: "PRACTICE", endedAt: null, concepts: { some: { conceptId } } },
    });
  });

  after(async () => {
    // Remove only what this test created (attempts and hint uses go with the session).
    await db.practiceSession.deleteMany({ where: { id: { in: sessionIds } } });
    // … and the mastery values recorded by its answers (seeded history is older).
    await db.masteryRecord.deleteMany({
      where: { studentId: amineId, source: "PRACTICE", recordedAt: { gte: startedAt } },
    });
    await disconnect();
  });

  /** Answers the current question; `correct` picks the right option / the model answer. */
  async function answer(correct: boolean) {
    const view = await getPractice(amineId, sessionId);
    const question = view!.question!;
    if (question.type === "MCQ") {
      const options = await db.questionOption.findMany({ where: { questionId: question.id } });
      const option = options.find((o) => o.isCorrect === correct)!;
      return submitPracticeAnswer(amineId, sessionId, { questionId: question.id, optionId: option.id });
    }
    const { modelAnswer } = await db.question.findUniqueOrThrow({ where: { id: question.id } });
    return submitPracticeAnswer(amineId, sessionId, {
      questionId: question.id,
      answer: correct ? modelAnswer : "I am not sure about this one at all.",
    });
  }

  it("lists the concepts of the student's own courses only", async () => {
    const { courses } = await practiceOverview(amineId);
    assert.deepEqual(
      courses.map((c) => c.courseCode),
      ["ACC 2301", "CSC 1401", "CSC 2302"]
    );
    const dsa = courses.find((c) => c.courseCode === "CSC 2302")!;
    assert.equal(dsa.concepts.length, 5);
    assert.equal(dsa.concepts.every((c) => c.questions === 5), true);
  });

  it("starts from a concept the student is Weak on (FR-026), and continues an open session", async () => {
    const mastery = (await currentMastery(amineId, [conceptId])).get(conceptId)!;
    assert.equal(ratingFor(mastery), "WEAK");

    const other = await db.concept.findFirstOrThrow({ where: { name: "Realism" } });
    assert.equal((await startPractice(amineId, courseId, other.id)).ok, false);

    const started = await startPractice(amineId, courseId, conceptId);
    assert.equal(started.ok, true);
    if (!started.ok) return;
    sessionId = started.sessionId;
    sessionIds.push(sessionId);

    const again = await startPractice(amineId, courseId, conceptId);
    assert.equal(again.ok && again.sessionId, sessionId);
  });

  it("shows an approved question with its source, and never which option is correct", async () => {
    const view = await getPractice(amineId, sessionId);
    assert.equal(view?.finished, false);
    assert.equal(view?.number, 1);
    assert.equal(view?.total, 5);
    // A student who is Weak on the concept starts at level 1.
    assert.equal(view?.level, 1);
    const question = view!.question!;
    assert.equal(question.difficulty, 1);
    assert.match(question.sourceLabel ?? "", /Lecture \d+ .*slide \d+/);
    assert.notEqual(question.material, null);
    assert.equal(question.options.length, 3);
    assert.equal(question.options.every((o) => !("isCorrect" in o)), true);
    const stored = await db.question.findUniqueOrThrow({ where: { id: question.id } });
    assert.equal(stored.status, "APPROVED");
  });

  it("gives approved hints one at a time and records each use (FR-022)", async () => {
    const question = (await getPractice(amineId, sessionId))!.question!;
    assert.equal(question.hints.length, 0);
    assert.equal(question.hintsLeft, 2);

    const first = await requestHint(amineId, sessionId, question.id);
    assert.equal(first.ok, true);
    const second = await requestHint(amineId, sessionId, question.id);
    assert.equal(second.ok, true);
    assert.equal((await requestHint(amineId, sessionId, question.id)).ok, false);

    const after = (await getPractice(amineId, sessionId))!.question!;
    assert.equal(after.hints.length, 2);
    assert.equal(after.hintsLeft, 0);
    const uses = await db.hintUsage.findMany({
      where: { sessionId, studentId: amineId },
      select: { hint: { select: { status: true, questionId: true } } },
    });
    assert.equal(uses.length, 2);
    assert.equal(uses.every((u) => u.hint.status === "APPROVED" && u.hint.questionId === question.id), true);

    // The hints do not contain the answer.
    const correct = await db.questionOption.findFirstOrThrow({
      where: { questionId: question.id, isCorrect: true },
    });
    assert.equal(after.hints.some((hint) => hint.includes(correct.text)), false);
  });

  it("does not reveal a hint the instructor has not approved", async () => {
    const question = (await getPractice(amineId, sessionId))!.question!;
    const hints = await db.hint.findMany({ where: { questionId: question.id }, orderBy: { position: "asc" } });
    await db.hintUsage.deleteMany({ where: { sessionId } });
    await db.hint.update({ where: { id: hints[0].id }, data: { status: "PROPOSED" } });
    try {
      const view = (await getPractice(amineId, sessionId))!.question!;
      assert.equal(view.hintsLeft, 1);
      const given = await requestHint(amineId, sessionId, question.id);
      assert.equal(given.ok && given.hint, hints[1].text);
      assert.equal((await requestHint(amineId, sessionId, question.id)).ok, false);
    } finally {
      await db.hint.update({ where: { id: hints[0].id }, data: { status: "APPROVED" } });
    }
  });

  it("gives a guiding question and a second try after a wrong answer (FR-023)", async () => {
    const before = (await getPractice(amineId, sessionId))!.question!;
    const masteryBefore = (await currentMastery(amineId, [conceptId])).get(conceptId)!;
    const wrong = await answer(false);
    assert.equal(wrong.ok, true);
    if (!wrong.ok) return;
    assert.equal(wrong.closed, false);

    // FR-028: the evaluated answer recorded a mastery value, and a wrong one lowers it.
    const records = await db.masteryRecord.findMany({
      where: { studentId: amineId, conceptId, source: "PRACTICE", recordedAt: { gte: startedAt } },
    });
    assert.equal(records.length, 1);
    assert.equal(records[0].value >= 0 && records[0].value < masteryBefore, true);

    const view = await getPractice(amineId, sessionId);
    assert.equal(view!.question!.id, before.id);
    assert.equal(view!.question!.tries, 1);
    assert.match(view!.question!.lastFeedback ?? "", /Not quite\..*\?/);
    // While a try is left, the explanation and the correct option stay hidden.
    assert.equal(await getAnswerReview(amineId, sessionId, wrong.attemptId), null);
  });

  it("shows the additional explanation once the question is closed", async () => {
    const wrongAgain = await answer(false);
    assert.equal(wrongAgain.ok, true);
    if (!wrongAgain.ok) return;
    assert.equal(wrongAgain.closed, true);
    const review = await getAnswerReview(amineId, sessionId, wrongAgain.attemptId);
    assert.equal(review?.isCorrect, false);
    assert.equal((review?.explanation.length ?? 0) > 20, true);
    assert.notEqual(review?.correctOption, null);
    assert.notEqual(review?.material, null);

    const view = await getPractice(amineId, sessionId);
    assert.equal(view?.number, 2);
    assert.equal(view?.history.length, 1);
    assert.equal(view?.history[0].tries, 2);
  });

  it("rejects an answer to a question that is not the current one", async () => {
    const view = await getPractice(amineId, sessionId);
    const stale = await submitPracticeAnswer(amineId, sessionId, {
      questionId: view!.history[0].questionId,
      answer: "again",
    });
    assert.equal(stale.ok, false);
    assert.equal((await requestHint(amineId, sessionId, view!.history[0].questionId)).ok, false);
  });

  it("guides but refuses to hand out the answer (FR-024)", async () => {
    const refused = await askSchola(amineId, sessionId, "Just give me the answer");
    assert.equal(refused.ok && refused.refused, true);
    const guided = await askSchola(amineId, sessionId, "What is the first step?");
    assert.equal(guided.ok && guided.refused, false);
    assert.equal((await askSchola(amineId, sessionId, "  ")).ok, false);
    assert.equal((await askSchola(amineId, sessionId, "x".repeat(301))).ok, false);
  });

  it("covers every question format and finishes after the last question (FR-012)", async () => {
    const types = new Set<string>();
    const levels: number[] = [];
    const difficulties: number[] = [];
    const changes: (string | null)[] = [];
    const masteryBefore = (await currentMastery(amineId, [conceptId])).get(conceptId)!;
    for (let i = 0; i < 4; i++) {
      const view = await getPractice(amineId, sessionId);
      types.add(view!.question!.type);
      levels.push(view!.level);
      difficulties.push(view!.question!.difficulty);
      const result = await answer(true);
      assert.equal(result.ok && result.closed, true, `question ${i + 2}`);
      if (!result.ok) return;
      changes.push((await getAnswerReview(amineId, sessionId, result.attemptId))!.levelChange);
    }
    assert.deepEqual([...types].sort(), ["CODE", "EXPLANATION", "MCQ", "SHORT"]);

    // FR-027: two wrong answers kept the level at 1 (it cannot go lower); the
    // third correct answer in a row raised it to 2, and the next question follows.
    assert.deepEqual(levels, [1, 1, 1, 2]);
    assert.deepEqual(changes, [null, null, "UP", null]);
    assert.deepEqual(difficulties, [1, 2, 2, 3]);

    // FR-028: one mastery value per evaluated answer (2 wrong + 4 correct), rising again.
    const records = await db.masteryRecord.count({
      where: { studentId: amineId, conceptId, source: "PRACTICE", recordedAt: { gte: startedAt } },
    });
    assert.equal(records, 6);
    const masteryAfter = (await currentMastery(amineId, [conceptId])).get(conceptId)!;
    assert.equal(masteryAfter > masteryBefore, true);

    const view = await getPractice(amineId, sessionId);
    assert.equal(view?.finished, true);
    assert.equal(view?.question, null);
    assert.equal(view?.history.length, 5);
    assert.equal(view?.history.filter((item) => item.isCorrect).length, 4);
    const stored = await db.practiceSession.findUniqueOrThrow({ where: { id: sessionId } });
    assert.notEqual(stored.endedAt, null);
    assert.equal((await answer(true).catch(() => ({ ok: false }))).ok, false);
  });

  it("keeps a session private to the student who started it (NFR-07)", async () => {
    assert.equal(await getPractice(saraId, sessionId), null);
    const view = await getPractice(amineId, sessionId);
    assert.equal(await getAnswerReview(saraId, sessionId, view!.history[0].attemptId), null);
    assert.equal((await requestHint(saraId, sessionId, view!.history[0].questionId)).ok, false);
    assert.equal((await askSchola(saraId, sessionId, "What is the first step?")).ok, false);
    assert.equal((await endPractice(saraId, sessionId)).ok, false);
    const submitted = await submitPracticeAnswer(saraId, sessionId, {
      questionId: view!.history[0].questionId,
      answer: "answering for someone else",
    });
    assert.equal(submitted.ok, false);
  });

  it("lets the student end a session early", async () => {
    const started = await startPractice(amineId, courseId, conceptId);
    assert.equal(started.ok, true);
    if (!started.ok) return;
    sessionIds.push(started.sessionId);
    assert.notEqual(started.sessionId, sessionId);
    assert.equal((await endPractice(amineId, started.sessionId)).ok, true);
    const view = await getPractice(amineId, started.sessionId);
    assert.equal(view?.finished, true);
    assert.equal(view?.question, null);
  });
});
