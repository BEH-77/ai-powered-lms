import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import { db } from "@/lib/db";
import { weakByConcept } from "@/server/class-stats";
import { studentIdsOf } from "@/server/access";
import {
  annotateInsight,
  courseStatsCsv,
  generateInsights,
  getClassOverview,
  insightFilters,
  listInsights,
  reviewInsight,
} from "@/server/insights";
import { LEILA, demoCourse, demoUser, disconnect } from "./helpers";

describe("class insights (FR-034 – FR-038, FR-042, FR-056, FR-061)", () => {
  let leilaId = "";
  let dsaId = "";
  let introId = "";
  let introSectionB = "";
  let accId = "";
  let irId = "";

  before(async () => {
    leilaId = (await demoUser(LEILA)).id;
    dsaId = (await demoCourse("CSC 2302")).id;
    const intro = await demoCourse("CSC 1401");
    introId = intro.id;
    introSectionB = intro.sections.find((s) => s.name === "Section B")!.id;
    accId = (await demoCourse("ACC 2301")).id;
    irId = (await demoCourse("IR 1301")).id;
  });

  after(disconnect);

  it("offers the sections and the assessments with scores as filters (FR-034)", async () => {
    const filters = await insightFilters(introId);
    assert.deepEqual(
      filters.sections.map((s) => [s.name, s.size]),
      [
        ["Section A", 8],
        ["Section B", 3],
      ]
    );
    // Quiz 2 of CSC 1401 is still to come, so only Quiz 1 has scores.
    assert.deepEqual(
      filters.assessments.map((a) => a.title),
      ["Quiz 1"]
    );
  });

  it("shows the share of students rated weak per concept (FR-034)", async () => {
    const overview = await getClassOverview(dsaId);
    assert.equal(overview.basis, "MASTERY");
    assert.equal(overview.groupSize, 8);
    assert.equal(overview.hidden, false);
    assert.equal(overview.weak.length, 5);
    const expected = await weakByConcept(dsaId, await studentIdsOf({ courseId: dsaId }));
    for (const row of overview.weak) {
      const stat = expected.find((s) => s.conceptId === row.conceptId)!;
      assert.equal(row.percentWeak, Math.round((stat.weak / 8) * 100));
      assert.equal(row.percentLost, null);
    }
    // Most-weak concept first.
    assert.equal(
      overview.weak.every((row, i, all) => i === 0 || all[i - 1].percentWeak! >= row.percentWeak!),
      true
    );
  });

  it("hides every statistic for a group under five students (NFR-11)", async () => {
    const small = await getClassOverview(introId, { sectionId: introSectionB });
    assert.equal(small.scopeLabel, "Section B");
    assert.equal(small.groupSize, 3);
    assert.equal(small.hidden, true);
    assert.equal(small.weak.every((row) => row.percentWeak === null), true);
    assert.deepEqual(small.questions, []);

    const accounting = await getClassOverview(accId);
    assert.equal(accounting.groupSize, 4);
    assert.equal(accounting.hidden, true);
    assert.deepEqual(accounting.questions, []);
    // … and no misconception is proposed from such a group.
    assert.deepEqual(await listInsights(accId), []);
  });

  it("ignores a section or assessment of another course", async () => {
    const overview = await getClassOverview(dsaId, {
      sectionId: introSectionB,
      assessmentId: "seed-quiz-csc-1401-quiz-1",
    });
    assert.equal(overview.basis, "MASTERY");
    assert.equal(overview.scopeLabel, "All sections");
    assert.equal(overview.groupSize, 8);
  });

  it("gives per-question statistics for practice questions (FR-035)", async () => {
    const overview = await getClassOverview(dsaId);
    assert.equal(overview.questions.length >= 15, true);
    const shown = overview.questions.filter((q) => q.percentCorrect !== null);
    assert.equal(shown.length > 0, true);
    for (const q of shown) {
      assert.equal(q.students >= 5, true);
      assert.equal(q.percentCorrect! >= 0 && q.percentCorrect! <= 100, true);
      assert.equal(q.meanAttempts! >= 1, true);
    }
    // Hardest first, and at least one question shows what students typically get wrong.
    assert.equal(
      shown.every((q, i) => i === 0 || shown[i - 1].percentCorrect! <= q.percentCorrect!),
      true
    );
    const withWrong = shown.find((q) => q.commonIncorrect.length > 0)!;
    assert.equal(withWrong.commonIncorrect[0].students >= 1, true);
    // A question answered by fewer than five students shows no numbers.
    for (const q of overview.questions.filter((q) => q.students < 5)) {
      assert.equal(q.percentCorrect, null);
      assert.deepEqual(q.commonIncorrect, []);
    }
  });

  it("shows where marks were lost in one assessment (FR-034, FR-056)", async () => {
    const overview = await getClassOverview(dsaId, { assessmentId: "seed-quiz-csc-2302-quiz-2" });
    assert.equal(overview.basis, "ASSESSMENT");
    assert.match(overview.scopeLabel, /^Quiz 2 · Section A$/);
    assert.equal(overview.hidden, false);
    const names = overview.weak.map((row) => row.conceptName).sort();
    assert.equal(names.includes("Nested loops"), true);
    for (const row of overview.weak) {
      assert.equal(row.students, 8);
      assert.equal(row.percentWeak, Math.round((row.weak / 8) * 100));
      assert.equal(row.percentLost! >= 0 && row.percentLost! <= 100, true);
    }
    assert.equal(overview.questions.length, 6);
    assert.equal(overview.questions[0].label, "Q1");
    assert.equal(overview.questions.every((q) => q.percentCorrect !== null && q.meanAttempts === null), true);
  });

  it("shows where marks were lost in one assignment, from approved grades only (FR-056)", async () => {
    const filters = await insightFilters(dsaId);
    assert.deepEqual(
      filters.assignments.map((a) => [a.title, a.sectionName]),
      [["Problem Set 3", "Section A"]]
    );
    // An assignment without an approved correction is not offered.
    assert.deepEqual((await insightFilters(accId)).assignments, []);

    const overview = await getClassOverview(dsaId, {
      assignmentId: "seed-assignment-dsa-problem-set-3",
    });
    assert.deepEqual(
      [overview.basis, overview.work, overview.scopeLabel, overview.hidden],
      ["ASSESSMENT", "assignment", "Problem Set 3 · Section A", false]
    );
    // Five corrections are approved in the demo data; the two AI drafts do not count.
    assert.deepEqual(
      overview.weak.map((r) => [r.conceptName, r.weak, r.students, r.percentWeak, r.percentLost]),
      [
        ["Nested loops", 2, 5, 40, 28],
        ["Recursion", 0, 5, 0, 19],
      ]
    );
    assert.deepEqual(
      overview.questions.map((q) => [q.label, q.conceptName, q.students, q.percentCorrect]),
      [
        ["Question 1", "Nested loops", 5, 72],
        ["Question 2", "Recursion", 5, 74],
        ["Question 3", "Recursion", 5, 85],
      ]
    );
    // Through another course the assignment is ignored: the view shows current mastery.
    const other = await getClassOverview(accId, {
      assignmentId: "seed-assignment-dsa-problem-set-3",
    });
    assert.deepEqual([other.basis, other.work], ["MASTERY", null]);
    // The imported assessments still work as before.
    const quiz = await getClassOverview(dsaId, { assessmentId: "seed-quiz-csc-2302-quiz-2" });
    assert.deepEqual([quiz.basis, quiz.work], ["ASSESSMENT", "assessment"]);
  });

  it("lists proposed insights with counts, anonymized excerpts and their questions (FR-036, FR-038)", async () => {
    const insights = await listInsights(dsaId);
    assert.equal(insights.length >= 2, true);
    const students = await db.user.findMany({
      where: { enrollments: { some: { section: { courseId: dsaId } } } },
      select: { name: true, email: true },
    });
    for (const insight of insights) {
      assert.equal(insight.answered >= 5, true);
      assert.equal(insight.affected >= 3 && insight.affected <= insight.answered, true);
      assert.equal(insight.evidence.length >= 1 && insight.evidence.length <= 3, true);
      for (const item of insight.evidence) {
        assert.notEqual(item.questionPrompt, null);
        for (const student of students) {
          assert.equal(item.excerpt.includes(student.email), false);
          assert.equal(item.excerpt.includes(student.name), false);
        }
      }
    }
  });

  it("compares an accepted misconception across successive assessments (FR-061)", async () => {
    const nested = (await listInsights(dsaId)).find((i) => i.conceptName === "Nested loops")!;
    assert.equal(nested.status, "ACCEPTED");
    assert.equal(nested.reviewedBy, "Dr. Leila Benali");
    assert.deepEqual(
      nested.trend.map((point) => point.title),
      ["Quiz 1", "Quiz 2"]
    );
    assert.equal(nested.trend[0].at < nested.trend[1].at, true);
    assert.equal(nested.trend.every((point) => point.students === 8 && point.percentWeak !== null), true);
  });

  it("lets the instructor accept, dismiss, reopen and annotate an insight (FR-037)", async () => {
    const target = (await listInsights(dsaId)).find((i) => i.status === "PROPOSED")!;
    try {
      assert.equal((await reviewInsight(dsaId, target.id, leilaId, "DISMISSED")).ok, true);
      assert.equal((await annotateInsight(dsaId, target.id, "  Not a real gap: the question was unclear.  ")).ok, true);
      let now = (await listInsights(dsaId)).find((i) => i.id === target.id)!;
      assert.equal(now.status, "DISMISSED");
      assert.equal(now.note, "Not a real gap: the question was unclear.");
      assert.equal(now.reviewedBy, "Dr. Leila Benali");

      assert.equal((await reviewInsight(dsaId, target.id, leilaId, "ACCEPTED")).ok, true);
      now = (await listInsights(dsaId)).find((i) => i.id === target.id)!;
      assert.equal(now.status, "ACCEPTED");

      assert.equal((await annotateInsight(dsaId, target.id, "x".repeat(1001))).ok, false);
      // Through another course the insight cannot be reached (NFR-08).
      assert.equal((await reviewInsight(irId, target.id, leilaId, "DISMISSED")).ok, false);
      assert.equal((await annotateInsight(irId, target.id, "note")).ok, false);
    } finally {
      await reviewInsight(dsaId, target.id, leilaId, "PROPOSED");
      await annotateInsight(dsaId, target.id, "");
    }
    const restored = (await listInsights(dsaId)).find((i) => i.id === target.id)!;
    assert.equal(restored.status, "PROPOSED");
    assert.equal(restored.reviewedBy, null);
  });

  it("re-proposes from the answers without touching reviewed insights (FR-036, FR-037)", async () => {
    const before = await listInsights(dsaId);
    const result = await generateInsights(dsaId);
    assert.equal(result.ok, true);
    const after = await listInsights(dsaId);
    assert.deepEqual(
      after.map((i) => [i.conceptName, i.status, i.affected, i.answered]).sort(),
      before.map((i) => [i.conceptName, i.status, i.affected, i.answered]).sort()
    );
    const accepted = after.find((i) => i.conceptName === "Nested loops")!;
    assert.equal(accepted.status, "ACCEPTED");
    assert.equal(accepted.note, before.find((i) => i.conceptName === "Nested loops")!.note);

    // A course whose group is too small gets no proposals at all.
    const none = await generateInsights(accId);
    assert.equal(none.ok, false);
    assert.deepEqual(await listInsights(accId), []);
  });

  it("exports concept and question statistics as CSV without student data (FR-042)", async () => {
    const csv = (await courseStatsCsv(dsaId, new Date("2026-11-12T10:00:00Z")))!;
    const lines = csv.split("\r\n");
    assert.match(lines[0], /^Schola course statistics,CSC 2302 Data Structures/);
    assert.equal(lines.includes("Concept,Emphasized,Students,Rated weak,% rated weak"), true);
    assert.equal(lines.some((line) => /^Nested loops,yes,8,\d+,\d+$/.test(line)), true);
    assert.equal(lines.some((line) => line.startsWith("Question,Concept,Format,Difficulty,")), true);
    assert.equal(lines.some((line) => /,multiple choice,1,\d+,/.test(line)), true);
    const students = await db.user.findMany({
      where: { enrollments: { some: { section: { courseId: dsaId } } } },
      select: { name: true, email: true },
    });
    for (const student of students) {
      assert.equal(csv.includes(student.email), false);
      assert.equal(csv.includes(student.name), false);
    }

    // A small course exports the counts but hides the percentages.
    const small = (await courseStatsCsv(accId, new Date()))!;
    assert.match(small, /hidden \(fewer than 5 students\)/);
    const equation = small.split("\r\n").find((line) => line.startsWith("Accounting equation,"))!;
    assert.equal(
      equation.endsWith("hidden (fewer than 5 students),hidden (fewer than 5 students)"),
      true
    );
    assert.equal(await courseStatsCsv("no-such-course", new Date()), null);
  });
});
