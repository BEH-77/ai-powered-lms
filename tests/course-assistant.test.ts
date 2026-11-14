import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  answerCourseQuestion,
  conceptIn,
  questionWords,
  suggestAddition,
  type CourseFacts,
} from "@/lib/ai/course-assistant";
import {
  MAX_COURSE_QUESTION,
  cleanQuestion,
  compareCoverage,
  coverageSummary,
  gapOf,
  isAppliedMaterial,
} from "@/lib/coverage";

const source = (fileName: string, linked: boolean) => ({
  materialId: fileName,
  fileName,
  pageStart: 1,
  pageEnd: 3,
  linked,
});

describe("resource coverage comparison (FR-057)", () => {
  it("recognises applied material by its name", () => {
    assert.equal(isAppliedMaterial("Exercise sheet 4.pdf"), true);
    assert.equal(isAppliedMaterial("Lab sheet 4 - Arrays.pdf"), true);
    assert.equal(isAppliedMaterial("Cafe case study.pdf"), true);
    assert.equal(isAppliedMaterial("Lecture 07 - Algorithm analysis.pdf"), false);
    assert.equal(isAppliedMaterial("Reading 4 - Realism.pdf"), false);
    // "lab" only as a word.
    assert.equal(isAppliedMaterial("Labour markets.pdf"), false);
  });

  it("names the most serious gap of a concept", () => {
    assert.equal(gapOf([]), "UNCOVERED");
    assert.equal(gapOf([source("Lecture 2.pdf", false), source("Exercise 2.pdf", false)]), "NOT_LINKED");
    assert.equal(gapOf([source("Lecture 2.pdf", true)]), "NO_PRACTICE");
    assert.equal(gapOf([source("Lecture 2.pdf", true), source("Exercise 2.pdf", false)]), null);
  });

  it("lists every concept of an assignment with its resources, gaps first", () => {
    const rows = compareCoverage(
      [
        { id: "c1", name: "Recursion" },
        { id: "c2", name: "Arrays" },
        { id: "c3", name: "Big-O" },
        { id: "c4", name: "Stacks" },
      ],
      [
        { conceptId: "c1", materialId: "lec", fileName: "Lecture 7.pdf", pageStart: 16, pageEnd: 20 },
        { conceptId: "c1", materialId: "ex", fileName: "Exercise sheet 4.pdf", pageStart: 4, pageEnd: 5 },
        { conceptId: "c3", materialId: "lec", fileName: "Lecture 7.pdf", pageStart: 4, pageEnd: 9 },
        { conceptId: "c4", materialId: "other", fileName: "Lecture 9.pdf", pageStart: 1, pageEnd: 2 },
      ],
      ["lec", "ex"]
    );
    assert.deepEqual(
      rows.map((r) => [r.name, r.gap]),
      [
        ["Arrays", "UNCOVERED"],
        ["Stacks", "NOT_LINKED"],
        ["Big-O", "NO_PRACTICE"],
        ["Recursion", null],
      ]
    );
    // Linked resources first, then by name.
    assert.deepEqual(
      rows[3].sources.map((s) => [s.fileName, s.linked]),
      [
        ["Exercise sheet 4.pdf", true],
        ["Lecture 7.pdf", true],
      ]
    );
    assert.deepEqual(coverageSummary(rows), { concepts: 4, covered: 3, uncovered: ["Arrays"], gaps: 3 });
    assert.deepEqual(coverageSummary([]), { concepts: 0, covered: 0, uncovered: [], gaps: 0 });
  });
});

describe("suggested additions (FR-058)", () => {
  const concept = { name: "Time complexity", description: "How the number of operations grows." };
  it("suggests new material for an uncovered concept", () => {
    const text = suggestAddition({ concept, gap: "UNCOVERED", misconception: null, source: null });
    assert.match(text, /^Add a short reading or a few slides that introduce Time complexity: how the number of operations grows\./);
  });
  it("suggests linking the resource that already covers it", () => {
    const text = suggestAddition({ concept, gap: "NOT_LINKED", misconception: null, source: "Lecture 07, slides 4–9" });
    assert.equal(text, "Link Lecture 07, slides 4–9 to this assignment, or add a resource on Time complexity that students can open from it.");
  });
  it("suggests an applied example that addresses the typical error", () => {
    const text = suggestAddition({
      concept,
      gap: "NO_PRACTICE",
      misconception: "Keeps constants in Big-O.",
      source: "Lecture 07, slides 4–9",
    });
    assert.equal(
      text,
      "Add an applied example on Time complexity next to Lecture 07, slides 4–9: a worked exercise or short case that shows one correct solution and the typical error (keeps constants in Big-O)."
    );
  });
});

const FACTS: CourseFacts = {
  courseCode: "CSC 2302",
  students: 8,
  hidden: false,
  concepts: [
    { id: "loops", name: "Nested loops", weak: 5, students: 8, percentWeak: 63 },
    { id: "rec", name: "Recursion", weak: 4, students: 8, percentWeak: 50 },
    { id: "big", name: "Time complexity", weak: 1, students: 8, percentWeak: 13 },
    { id: "trees", name: "Binary trees", weak: 0, students: 8, percentWeak: 0 },
  ],
  insights: [
    {
      conceptId: "loops",
      title: "Recurring gap in Nested loops: adds nested-loop costs instead of multiplying them.",
      detail: "3 gave the same incorrect answer: “An inner loop counts as a constant.”",
      affected: 4,
      answered: 8,
      accepted: true,
      excerpts: 3,
    },
  ],
  work: [
    {
      id: "q1",
      kind: "assessment",
      title: "Quiz 1",
      concepts: [{ conceptId: "loops", weak: 7, students: 8, percentWeak: 88, percentLost: 56 }],
    },
    {
      id: "ps3",
      kind: "assignment",
      title: "Problem Set 3",
      concepts: [
        { conceptId: "loops", weak: 2, students: 5, percentWeak: 40, percentLost: 28 },
        { conceptId: "rec", weak: 0, students: 5, percentWeak: 0, percentLost: 19 },
      ],
    },
  ],
  gaps: [
    {
      assignmentTitle: "Problem Set 3",
      conceptId: "big",
      conceptName: "Time complexity",
      gap: "Explained, but without applied material (exercise, lab or case study)",
      suggestion: "Add an applied example on Time complexity.",
    },
  ],
  rosterNames: ["Amine Tazi", "Hamza Bennani"],
};

const ask = (question: string, facts = FACTS, topicConceptId: string | null = null) =>
  answerCourseQuestion({ question, facts, topicConceptId });

describe("course chat answers from saved statistics and evidence (FR-060)", () => {
  it("finds the concept a question names, also in other word forms", () => {
    assert.deepEqual(questionWords("Nested loops"), ["nested", "loop"]);
    assert.equal(conceptIn("Why are students missing nested-loop complexity?", FACTS.concepts)?.id, "loops");
    assert.equal(conceptIn("tell me about recursion", FACTS.concepts)?.id, "rec");
    assert.equal(conceptIn("How is the class doing?", FACTS.concepts), null);
  });

  it("answers about a concept with its saved misconception and evidence (as in the wireframe)", () => {
    const answer = ask("Why are students missing nested-loop complexity?");
    assert.equal(answer.headline, "4 of 8 students made this error.");
    assert.match(answer.text, /adds nested-loop costs instead of multiplying them/);
    assert.match(answer.text, /5 of 8 students are currently rated weak on Nested loops\./);
    assert.equal(answer.conceptId, "loops");
    assert.deepEqual(answer.link, { label: "View 3 highlighted, anonymized answers →", view: "insights" });
  });

  it("follows the topic into earlier graded work, with the trend", () => {
    const answer = ask("What about earlier assignments?", FACTS, "loops");
    assert.equal(answer.headline, "2 of 5 students were weak on Nested loops in Problem Set 3.");
    assert.match(answer.text, /^Quiz 1: 7 of 8 students under 60% of the points \(88%\), 56% of the points lost on average\./);
    assert.match(answer.text, /From 88% to 40% of students weak between Quiz 1 and Problem Set 3\./);
    assert.deepEqual(answer.link, {
      label: "Open Problem Set 3 in class insights →",
      view: "work",
      workId: "ps3",
      workKind: "assignment",
    });
  });

  it("without a topic, says where the latest graded work lost most marks", () => {
    const answer = ask("How did the last assignment go?");
    assert.equal(answer.headline, "Problem Set 3: most marks were lost on Nested loops (28% of its points).");
    assert.match(answer.text, /Recursion: 19% of the points lost, 0 of 5 students under 60%\./);
  });

  it("ranks the weakest concepts", () => {
    const answer = ask("Which concepts are the weakest?");
    assert.equal(answer.headline, "Nested loops is the weakest concept: 5 of 8 students are rated weak (63%).");
    assert.equal(answer.text, "Next: Recursion (4 of 8, 50%), Time complexity (1 of 8, 13%).");
  });

  it("lists the resource gaps with their suggestion", () => {
    const answer = ask("Where are the gaps in the course resources?");
    assert.equal(answer.headline, "1 resource gap in the assignments of this course.");
    assert.match(answer.text, /^Problem Set 3 · Time complexity: Explained, but without applied material/);
    assert.equal(answer.link?.view, "coverage");
    assert.equal(ask("Are the slides on recursion enough?").headline, "No resource gap was found for Recursion.");
  });

  it("never discusses one student (NFR-07, NFR-16)", () => {
    for (const question of ["How is Amine doing?", "Who made the nested loops error?", "Which students are weak on recursion?"]) {
      const answer = ask(question);
      assert.equal(answer.headline, "The course chat does not name students.", question);
      assert.equal(answer.link?.view, "students");
      assert.equal(/Tazi|Bennani|Amine|Hamza/.test(JSON.stringify(answer)), false);
    }
  });

  it("gives no class statistic for a group under five students (NFR-11)", () => {
    const small: CourseFacts = { ...FACTS, students: 4, hidden: true, insights: [], work: [] };
    for (const question of ["Which concepts are the weakest?", "Why are students missing nested loops?", "What about earlier quizzes?"]) {
      const answer = ask(question, small);
      assert.equal(answer.headline, "Class statistics are hidden for this course.", question);
      assert.equal(/\d+ of \d+|%/.test(answer.text + answer.headline), false);
    }
    // Resources involve no student data and are still answered.
    assert.equal(ask("Any gaps in the materials?", small).headline, "1 resource gap in the assignments of this course.");
  });

  it("explains what it can answer, and is deterministic", () => {
    const answer = ask("hello");
    assert.equal(answer.headline, "I can answer from this course's saved statistics and evidence.");
    assert.match(answer.text, /Why are students missing Nested loops\?/);
    assert.deepEqual(ask("Which concepts are the weakest?"), ask("Which concepts are the weakest?"));
  });

  it("accepts a question of 1 to 500 characters", () => {
    assert.deepEqual(cleanQuestion("  Why   now? "), { ok: true, text: "Why now?" });
    assert.equal(cleanQuestion("  ").ok, false);
    assert.equal(cleanQuestion("x".repeat(MAX_COURSE_QUESTION)).ok, true);
    assert.equal(cleanQuestion("x".repeat(MAX_COURSE_QUESTION + 1)).ok, false);
  });
});
