import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { buildPdf } from "@/lib/pdf";
import {
  historyFileName,
  historyPdfBlocks,
  summarizeSession,
  type HistorySession,
} from "@/lib/practice-history";
import {
  compareChecks,
  conceptTrend,
  valueAt,
  weekEnds,
  weeklyAverages,
  type Measurement,
} from "@/lib/progress";
import {
  buildStudyPlan,
  priorityOf,
  rankConcepts,
  type PlanConcept,
  type PlanSource,
} from "@/lib/study-plan";

const concept = (over: Partial<PlanConcept> & { name: string }): PlanConcept => ({
  id: over.name.toLowerCase(),
  mastery: 50,
  emphasized: false,
  daysToAssessment: null,
  ...over,
});

describe("study plan priority (FR-030)", () => {
  it("puts weaker concepts first", () => {
    const ranked = rankConcepts([
      concept({ name: "A", mastery: 70 }),
      concept({ name: "B", mastery: 35 }),
      concept({ name: "C", mastery: 55 }),
    ]);
    assert.deepEqual(
      ranked.map((c) => c.name),
      ["B", "C", "A"]
    );
  });

  it("moves a concept up when the instructor emphasizes it", () => {
    const plain = concept({ name: "Plain", mastery: 50 });
    const starred = concept({ name: "Starred", mastery: 55, emphasized: true });
    assert.equal(priorityOf(starred) > priorityOf(plain), true);
    assert.deepEqual(
      rankConcepts([plain, starred]).map((c) => c.name),
      ["Starred", "Plain"]
    );
  });

  it("moves a concept up the sooner it is assessed", () => {
    const later = concept({ name: "Later", mastery: 50, daysToAssessment: 12 });
    const soon = concept({ name: "Soon", mastery: 50, daysToAssessment: 2 });
    const none = concept({ name: "None", mastery: 50 });
    const far = concept({ name: "Far", mastery: 50, daysToAssessment: 40 });
    assert.equal(priorityOf(soon) > priorityOf(later), true);
    assert.equal(priorityOf(later) > priorityOf(none), true);
    assert.equal(priorityOf(far), priorityOf(none));
    assert.equal(priorityOf(concept({ name: "Today", daysToAssessment: 0 })) - priorityOf(none), 30);
  });

  it("leaves Strong concepts off the list and explains each entry", () => {
    const ranked = rankConcepts([
      concept({ name: "Strong", mastery: 90, emphasized: true, daysToAssessment: 1 }),
      concept({ name: "Weak", mastery: 30, emphasized: true, daysToAssessment: 3 }),
      concept({ name: "New", mastery: null }),
    ]);
    assert.deepEqual(
      ranked.map((c) => c.name),
      ["Weak", "New"]
    );
    assert.deepEqual(ranked[0].reasons, ["Weak", "emphasized by your instructor", "assessed in 3 days"]);
    assert.deepEqual(ranked[1].reasons, ["not rated yet"]);
  });

  it("builds practice steps, one review of the source and a final re-check", () => {
    const sources = new Map<string, PlanSource>([
      ["b", { materialId: "m1", label: "Lecture 07, slides 10–15", page: 10 }],
    ]);
    const plan = buildStudyPlan(
      [
        concept({ name: "A", mastery: 70 }),
        concept({ name: "B", mastery: 35 }),
        concept({ name: "C", mastery: 55 }),
        concept({ name: "D", mastery: 65 }),
        concept({ name: "E", mastery: 95 }),
      ],
      sources
    );
    assert.deepEqual(
      plan.map((step) => step.kind),
      ["PRACTICE", "REVIEW", "PRACTICE", "PRACTICE", "RECHECK"]
    );
    assert.equal(plan[0].kind === "PRACTICE" && plan[0].minutes, 20);
    assert.equal(plan[0].kind === "PRACTICE" && plan[0].concept.name, "B");
    assert.equal(plan[1].kind === "REVIEW" && plan[1].source.label, "Lecture 07, slides 10–15");
    // 20 minutes for a Weak concept (C, 55), 15 for an Okay one (D, 65).
    assert.equal(plan[2].kind === "PRACTICE" && plan[2].minutes, 20);
    assert.equal(plan[3].kind === "PRACTICE" && plan[3].minutes, 15);
    assert.deepEqual(plan[4], { kind: "RECHECK", conceptIds: ["b", "c", "d"] });
  });

  it("is empty when every concept is Strong", () => {
    assert.deepEqual(buildStudyPlan([concept({ name: "A", mastery: 88 })], new Map()), []);
  });
});

const NOW = new Date("2026-11-12T12:00:00Z");
const daysAgo = (days: number) => new Date(NOW.getTime() - days * 86_400_000);
const m = (conceptId: string, value: number, days: number): Measurement => ({
  conceptId,
  value,
  recordedAt: daysAgo(days),
});

describe("mastery history (FR-029)", () => {
  it("ends the last week now and the others seven days apart", () => {
    const ends = weekEnds(NOW);
    assert.equal(ends.length, 6);
    assert.equal(ends[5].getTime(), NOW.getTime());
    assert.equal(ends[0].getTime(), daysAgo(35).getTime());
  });

  it("uses the latest measurement up to a moment", () => {
    const own = [m("a", 40, 30), m("a", 55, 10), m("a", 70, 1)];
    assert.equal(valueAt(own, daysAgo(40)), null);
    assert.equal(valueAt(own, daysAgo(20)), 40);
    assert.equal(valueAt(own, daysAgo(10)), 55);
    assert.equal(valueAt(own, NOW), 70);
  });

  it("averages the concepts that were rated by the end of each week", () => {
    const records = [m("a", 40, 36), m("a", 60, 8), m("b", 80, 9), m("b", 90, 0.5)];
    const weeks = weeklyAverages(records, ["a", "b", "c"], NOW);
    assert.deepEqual(
      weeks.map((w) => w.average),
      [40, 40, 40, 40, 70, 75]
    );
    assert.deepEqual(
      weeks.map((w) => w.rated),
      [1, 1, 1, 1, 2, 2]
    );
    assert.equal(weeks[0].label, "Week 1");
    assert.equal(weeks[5].label, "Week 6");
    assert.equal(weeklyAverages([], ["a"], NOW)[5].average, null);
  });

  it("highlights concepts that improved from Weak to Okay or Strong", () => {
    assert.deepEqual(conceptTrend([41, 50, 64]), {
      first: 41,
      latest: 64,
      change: 23,
      improvedFromWeak: true,
      note: "improved from Weak",
    });
    assert.equal(conceptTrend([48, 62, 81]).note, "gap closed");
    // Still Weak, always Okay or better, or fallen back: not highlighted.
    assert.equal(conceptTrend([30, 38]).improvedFromWeak, false);
    assert.equal(conceptTrend([70, 86]).improvedFromWeak, false);
    assert.equal(conceptTrend([70, 45]).improvedFromWeak, false);
    assert.equal(conceptTrend([]).latest, null);
  });
});

describe("repeating an understanding check (FR-031)", () => {
  it("compares the previous and the latest rating", () => {
    assert.equal(compareChecks([]), null);
    assert.deepEqual(compareChecks([40]), { previous: null, latest: 40, direction: null });
    assert.deepEqual(compareChecks([40, 65]), { previous: 40, latest: 65, direction: "UP" });
    assert.deepEqual(compareChecks([20, 85, 55]), { previous: 85, latest: 55, direction: "DOWN" });
    // A few more points inside the same rating is not a change of rating.
    assert.equal(compareChecks([62, 75])?.direction, "SAME");
  });
});

const session: HistorySession = {
  id: "s1",
  kind: "PRACTICE",
  startedAt: new Date("2026-11-10T17:00:00Z"),
  endedAt: new Date("2026-11-10T17:20:00Z"),
  courseCode: "CSC 2302",
  courseTitle: "Data Structures",
  conceptNames: ["Nested loops"],
  attempts: [
    {
      at: new Date("2026-11-10T17:02:00Z"),
      questionId: "q1",
      prompt: "Which statement about nested loops is correct?",
      type: "MCQ",
      conceptName: "Nested loops",
      difficulty: 1,
      answerText: "An inner loop always counts as a constant-time step.",
      isCorrect: false,
      score: 0,
    },
    {
      at: new Date("2026-11-10T17:05:00Z"),
      questionId: "q1",
      prompt: "Which statement about nested loops is correct?",
      type: "MCQ",
      conceptName: "Nested loops",
      difficulty: 1,
      answerText: "Two nested loops that each run n times execute the inner body n × n times.",
      isCorrect: true,
      score: 100,
    },
    {
      at: new Date("2026-11-10T17:09:00Z"),
      questionId: "q2",
      prompt: "In one or two sentences, define: nested loops.",
      type: "SHORT",
      conceptName: "Nested loops",
      difficulty: 1,
      answerText: "A loop inside a loop.",
      isCorrect: false,
      score: 40,
    },
  ],
  hints: [
    {
      at: new Date("2026-11-10T17:04:00Z"),
      text: "For one pass of the outer loop, how many times does the inner body run?",
      questionId: "q1",
    },
  ],
};

describe("practice log and PDF export (FR-032)", () => {
  it("summarizes a session for the log", () => {
    const summary = summarizeSession(session);
    assert.equal(summary.title, "Nested loops");
    assert.equal(summary.questions, 2);
    assert.equal(summary.answers, 3);
    assert.equal(summary.correct, 1);
    assert.equal(summary.detail, "1 question · 1 correct · 1 hint");
    assert.equal(
      summarizeSession({ ...session, kind: "CHECK", hints: [] }).title,
      "Understanding check"
    );
  });

  it("includes dates, concepts, attempts and hints in the document", () => {
    const blocks = historyPdfBlocks({ studentName: "Amine Tazi", sessions: [session], now: NOW });
    const text = blocks.map((b) => ("text" in b ? b.text : "")).join("\n");
    assert.match(text, /Practice history/);
    assert.match(text, /Amine Tazi/);
    assert.match(text, /Nov 10/); // date
    assert.match(text, /Practice: Nested loops/); // concept
    assert.match(text, /CSC 2302 Data Structures/);
    assert.match(text, /Answer: An inner loop always counts/); // attempts
    assert.match(text, /Result: Not correct \(0\/100\)/);
    assert.match(text, /Result: Correct \(100\/100\)/);
    assert.match(text, /Hint used: For one pass of the outer loop/); // hints
    // The question is printed once, then both answers, with the hint between them.
    assert.equal(text.split("Which statement about nested loops is correct?").length - 1, 1);
    assert.equal(
      text.indexOf("Hint used") > text.indexOf("An inner loop always") &&
        text.indexOf("Hint used") < text.indexOf("Two nested loops that each"),
      true
    );
  });

  it("produces a valid PDF, also when there is nothing to export", () => {
    for (const sessions of [[session], []]) {
      const pdf = buildPdf(historyPdfBlocks({ studentName: "Amine Tazi", sessions, now: NOW }));
      const file = Buffer.from(pdf).toString("latin1");
      assert.equal(file.startsWith("%PDF-1.4"), true);
      assert.equal(file.trimEnd().endsWith("%%EOF"), true);
    }
    const empty = historyPdfBlocks({ studentName: "Amine Tazi", sessions: [], now: NOW });
    assert.equal(empty.some((b) => "text" in b && b.text === "No practice yet."), true);
    assert.equal(historyFileName(NOW), "schola-practice-history-2026-11-12.pdf");
  });
});
