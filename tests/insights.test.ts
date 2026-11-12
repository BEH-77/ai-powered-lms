import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { mockAi } from "@/lib/ai/mock";
import {
  EXCERPT_LENGTH,
  anonymize,
  assessmentConceptStats,
  commonIncorrect,
  insightCandidates,
  insightDetail,
  questionStats,
  type ResponseRow,
} from "@/lib/insights";

const AT = new Date("2026-11-10T10:00:00Z");
const row = (
  studentId: string,
  isCorrect: boolean,
  answer = isCorrect ? "right" : "wrong",
  over: Partial<ResponseRow> = {}
): ResponseRow => ({
  studentId,
  questionId: "q1",
  conceptId: "c1",
  answer,
  isCorrect,
  at: AT,
  ...over,
});

describe("question statistics (FR-035)", () => {
  it("gives the share of students who got it right and the mean attempts", () => {
    const rows = [
      row("s1", true),
      row("s2", false),
      row("s2", true),
      row("s3", false),
      row("s3", false),
      row("s4", true),
      row("s5", false, "Wrong"),
    ];
    const [stat] = questionStats(rows);
    assert.equal(stat.students, 5);
    // s1, s2 and s4 got it right (s2 on the second try): 3 of 5.
    assert.equal(stat.percentCorrect, 60);
    assert.equal(stat.meanAttempts, 1.4);
    // "wrong" and "Wrong" are the same answer; counted per student, not per attempt.
    assert.deepEqual(stat.commonIncorrect, [{ text: "wrong", students: 3 }]);
  });

  it("orders incorrect answers by how many students gave them", () => {
    const rows = [
      row("s1", false, "adds the costs"),
      row("s2", false, "adds the costs"),
      row("s3", false, "constant time"),
      row("s4", true),
    ];
    assert.deepEqual(commonIncorrect(rows), [
      { text: "adds the costs", students: 2 },
      { text: "constant time", students: 1 },
    ]);
    assert.equal(commonIncorrect(rows, 1).length, 1);
  });

  it("hides the numbers when fewer than five students answered (NFR-11)", () => {
    const [stat] = questionStats([row("s1", true), row("s2", false), row("s3", false), row("s4", false)]);
    assert.equal(stat.students, 4);
    assert.equal(stat.percentCorrect, null);
    assert.equal(stat.meanAttempts, null);
    assert.deepEqual(stat.commonIncorrect, []);
  });
});

describe("assessment results by concept (FR-034, FR-056)", () => {
  const questions = [
    { id: "q1", maxPoints: 4, conceptId: "loops" },
    { id: "q2", maxPoints: 6, conceptId: "loops" },
    { id: "q3", maxPoints: 5, conceptId: "trees" },
    { id: "q4", maxPoints: 5, conceptId: null },
  ];
  const score = (studentId: string, q1: number, q2: number, q3: number) => [
    { questionId: "q1", studentId, points: q1 },
    { questionId: "q2", studentId, points: q2 },
    { questionId: "q3", studentId, points: q3 },
    { questionId: "q4", studentId, points: 5 },
  ];

  it("counts students under 60% of a concept's points as weak", () => {
    const scores = [
      ...score("s1", 4, 6, 5), // loops 100%
      ...score("s2", 2, 3, 5), // loops 50% → weak
      ...score("s3", 1, 2, 2), // loops 30% → weak, trees 40% → weak
      ...score("s4", 4, 2, 5), // loops 60% → not weak
      ...score("s5", 0, 0, 5), // loops 0% → weak
    ];
    const stats = new Map(assessmentConceptStats(questions, scores).map((s) => [s.conceptId, s]));
    assert.deepEqual(stats.get("loops"), {
      conceptId: "loops",
      students: 5,
      weak: 3,
      percentWeak: 60,
      percentLost: 52, // (0 + 50 + 70 + 40 + 100) / 5
    });
    assert.equal(stats.get("trees")?.percentWeak, 20);
    // The question without a concept is left out.
    assert.equal(stats.size, 2);
  });

  it("hides percentages when fewer than five students have scores (NFR-11)", () => {
    const scores = [...score("s1", 4, 6, 5), ...score("s2", 0, 0, 0)];
    const [loops] = assessmentConceptStats(questions, scores);
    assert.equal(loops.students, 2);
    assert.equal(loops.percentWeak, null);
    assert.equal(loops.percentLost, null);
  });
});

describe("recurring misconceptions (FR-036)", () => {
  const sevenStudents = [
    row("s1", false, "Two nested loops cost O(n) + O(n).", { written: true }),
    row("s2", false, "Two nested loops cost O(n) + O(n).", { written: true }),
    row("s3", false, "I add the cost of each loop, so it stays linear, as Amine Tazi told me.", {
      written: true,
      questionId: "q2",
    }),
    row("s3", false, "An inner loop is constant time.", { questionId: "q3" }),
    row("s4", false, "An inner loop is constant time.", { questionId: "q3" }),
    row("s5", true),
    row("s6", true),
    row("s7", true),
  ];

  it("proposes a concept with enough students answering incorrectly", () => {
    const [candidate, ...rest] = insightCandidates(sevenStudents, ["Amine Tazi"]);
    assert.equal(rest.length, 0);
    assert.equal(candidate.conceptId, "c1");
    assert.equal(candidate.answered, 7);
    assert.equal(candidate.affected, 4);
    assert.deepEqual(candidate.top, { text: "An inner loop is constant time.", students: 2 });
    assert.equal(insightDetail(candidate), "2 gave the same incorrect answer: “An inner loop is constant time.”");
  });

  it("gives at most three excerpts, from different students, written answers first", () => {
    const [candidate] = insightCandidates(sevenStudents, ["Amine Tazi"]);
    assert.equal(candidate.evidence.length, 3);
    assert.equal(candidate.evidence[0].questionId, "q2");
    assert.match(candidate.evidence[0].excerpt, /I add the cost of each loop/);
    assert.equal(candidate.evidence[1].excerpt, "Two nested loops cost O(n) + O(n).");
    // s2 wrote the same sentence as s1, so the third excerpt is the chosen option of s4.
    assert.equal(candidate.evidence[2].excerpt, "An inner loop is constant time.");
  });

  it("anonymizes the excerpts", () => {
    const [candidate] = insightCandidates(sevenStudents, ["Amine Tazi"]);
    assert.equal(candidate.evidence.some((e) => /Amine|Tazi/.test(e.excerpt)), false);
    assert.match(candidate.evidence[0].excerpt, /\[name\] \[name\] told me/);
    assert.equal(
      anonymize("Ask sara.idrissi@schola.test or Sara about it", ["Sara Idrissi"]),
      "Ask [email] or [name] about it"
    );
    const long = anonymize("word ".repeat(100));
    assert.equal(long.length, EXCERPT_LENGTH);
    assert.equal(long.endsWith("…"), true);
  });

  it("proposes nothing for fewer than five students (NFR-11)", () => {
    const four = [row("s1", false), row("s2", false), row("s3", false), row("s4", false)];
    assert.deepEqual(insightCandidates(four), []);
  });

  it("proposes nothing when too few students are affected", () => {
    // Two of six affected: under the minimum of three.
    const few = [row("s1", false), row("s2", false), row("s3", true), row("s4", true), row("s5", true), row("s6", true)];
    assert.deepEqual(insightCandidates(few), []);
    // Three of eleven affected: under 30% of those who answered.
    const diluted = [
      row("s1", false),
      row("s2", false),
      row("s3", false),
      ...Array.from({ length: 8 }, (_, i) => row(`ok${i}`, true)),
    ];
    assert.deepEqual(insightCandidates(diluted), []);
  });

  it("lets the simulated AI word the misconception, not count it", async () => {
    const known = await mockAi.nameMisconception({
      conceptName: "Nested loops",
      incorrectAnswers: ["Two nested loops cost O(n) + O(n)."],
    });
    assert.equal(known, "Recurring gap in Nested loops: adds nested-loop costs instead of multiplying them.");
    const unknown = await mockAi.nameMisconception({
      conceptName: "Hash tables",
      incorrectAnswers: ["a", "b"],
    });
    assert.match(unknown, /^Recurring gap in Hash tables: 2 incorrect answers/);
  });
});
