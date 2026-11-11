import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { mockAi } from "@/lib/ai/mock";
import { breakdownByConcept, formatPoints, parseScores, totalPercent } from "@/lib/assessments";
import { ratingFor } from "@/lib/rating";

describe("scores CSV (FR-019)", () => {
  it("reads question columns, a max row and one row per student", () => {
    const parsed = parseScores(
      "email,Q1,Q2,Q3\nmax,4,6,10\nA@schola.test,4,3,7.5\nb@schola.test,2,,10\n"
    );
    assert.deepEqual(parsed.problems, []);
    assert.deepEqual(parsed.labels, ["Q1", "Q2", "Q3"]);
    assert.deepEqual(parsed.max, [4, 6, 10]);
    assert.deepEqual(parsed.rows, [
      { line: 3, email: "a@schola.test", points: [4, 3, 7.5] },
      { line: 4, email: "b@schola.test", points: [2, null, 10] },
    ]);
  });

  it("accepts semicolons with decimal commas", () => {
    const parsed = parseScores("email;Q1;Q2\na@schola.test;2,5;3\n");
    assert.deepEqual(parsed.rows[0].points, [2.5, 3]);
  });

  it("reports bad rows with their line and keeps the good ones", () => {
    const parsed = parseScores(
      "email,Q1\nnot-an-email,3\na@schola.test,abc\nb@schola.test,3\nb@schola.test,4\n"
    );
    assert.equal(parsed.rows.length, 1);
    assert.equal(parsed.problems.length, 3);
    assert.match(parsed.problems[0], /Line 2/);
    assert.match(parsed.problems[1], /not a number \(Q1\)/);
    assert.match(parsed.problems[2], /more than once/);
  });

  it("rejects files without an email column or question columns", () => {
    assert.match(parseScores("").problems[0], /empty/);
    assert.match(parseScores("name,Q1\nx,1").problems[0], /email/);
    assert.match(parseScores("email\na@schola.test").problems[0], /one column per question/);
    assert.match(parseScores("email,Q1,q1\na@schola.test,1,2").problems[0], /same name/);
  });
});

describe("concept breakdown of an assessment (FR-020)", () => {
  // The example on wireframe WF-05, with stand-in concept ids.
  const questions = [
    { id: "q1", maxPoints: 12, conceptId: "select" },
    { id: "q2", maxPoints: 10, conceptId: "aggregation" },
    { id: "q3", maxPoints: 8, conceptId: "joins" },
    { id: "q4", maxPoints: 8, conceptId: "joins" },
    { id: "q5", maxPoints: 12, conceptId: "normalization" },
    { id: "q6", maxPoints: 5, conceptId: null },
  ];
  const scores = new Map([
    ["q1", 12],
    ["q2", 7],
    ["q3", 3],
    ["q4", 1],
    ["q5", 6],
    ["q6", 5],
  ]);

  it("adds up points lost per concept and rates each concept", () => {
    const rows = breakdownByConcept(questions, scores);
    assert.deepEqual(
      rows.map((r) => [r.conceptId, r.lost, r.max, ratingFor(r.percent)]),
      [
        ["select", 0, 12, "STRONG"],
        ["aggregation", 3, 10, "OKAY"],
        ["joins", 12, 16, "WEAK"],
        ["normalization", 6, 12, "WEAK"],
      ]
    );
  });

  it("computes the overall percentage over scored questions only", () => {
    assert.equal(totalPercent(questions, scores), 62);
    assert.equal(totalPercent(questions, new Map([["q1", 6]])), 50);
    assert.equal(totalPercent(questions, new Map()), null);
  });

  it("skips questions the student has no score for", () => {
    const rows = breakdownByConcept(questions, new Map([["q3", 8]]));
    assert.deepEqual(rows, [{ conceptId: "joins", earned: 8, max: 8, lost: 0, percent: 100 }]);
  });

  it("formats points without needless decimals", () => {
    assert.equal(formatPoints(3), "3");
    assert.equal(formatPoints(2.5), "2.5");
  });
});

describe("reason for lost points (simulated AI)", () => {
  const reason = (earned: number, max: number, conceptName = "Nested loops") =>
    mockAi.explainLostPoints({ conceptName, earned, max });

  it("matches the amount of points lost", async () => {
    assert.equal(await reason(8, 8), "All correct");
    assert.equal(await reason(9, 10), "Nearly all correct: a small slip");
    assert.equal(await reason(7, 10), "One step mixed up");
    assert.equal(await reason(2, 8), "Likely issue: adds nested-loop costs instead of multiplying them");
  });

  it("stays generic for a concept it has no notes on", async () => {
    assert.equal(await reason(1, 10, "Requirements elicitation"), "Most points lost on this concept");
    assert.equal(await reason(4, 10, "Requirements elicitation"), "Several steps missed on this concept");
  });
});
