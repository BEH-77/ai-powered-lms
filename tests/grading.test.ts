import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  criterionKind,
  draftCorrection,
  passages,
  summarizeAnswer,
  type GradingInput,
} from "@/lib/ai/grading";
import {
  MAX_GRADE_COMMENT,
  cleanCorrections,
  draftingProblem,
  gradeStage,
  nextStage,
  parseScore,
  splitAtExcerpt,
  sumPoints,
  visibleToStudent,
  type GradeAction,
  type GradeStage,
} from "@/lib/grading";

const RUBRIC = [
  { name: "Concept accuracy", description: "Costs of nested loops multiply.", weight: 40 },
  { name: "Evidence from sources", description: "Every result needs a one-sentence reason, also for an empty list.", weight: 30 },
  { name: "Reasoning", description: "The argument follows from the evidence.", weight: 20 },
  { name: "Writing and clarity", description: "Clear.", weight: 10 },
];
const CONCEPTS = [
  { name: "Time complexity", description: "How the number of operations grows with the input size." },
  { name: "Nested loops", description: "The costs of nested loops multiply." },
  { name: "Recursion", description: "A function calls itself until a base case." },
];
const LOOPS: GradingInput["question"] = {
  type: "SHORT",
  prompt:
    "A loop runs n times and, inside it, a second loop runs n times. State the time complexity of the whole fragment in big-O notation and give the reason in one sentence.",
  maxPoints: 5,
};
const CODE: GradingInput["question"] = {
  type: "CODE",
  prompt:
    "Write a recursive function sum_list(values) that returns the sum of a list of numbers without using a loop. State its time complexity.",
  maxPoints: 10,
};
const grade = (question: GradingInput["question"], answer: string, criteria = RUBRIC) =>
  draftCorrection({ question, answer, criteria, concepts: CONCEPTS });

const STRONG =
  "O(n^2). The inner loop runs n times for each of the n passes of the outer loop, so the costs multiply: n times n.";
const OKAY = "O(n^2) because there are two loops.";
const WRONG = "O(2n), which is O(n). The first loop costs n and the second loop costs n, so I add them.";
const RECURSIVE =
  "def sum_list(values):\n    if len(values) == 0:\n        return 0\n    return values[0] + sum_list(values[1:])\n\nOne call per element, so O(n).";

describe("draft corrections from the approved rubric (FR-049, FR-050)", () => {
  it("reads what a criterion is about from its name", () => {
    assert.equal(criterionKind("Concept accuracy"), "ACCURACY");
    assert.equal(criterionKind("Correctness"), "ACCURACY");
    assert.equal(criterionKind("Evidence from sources"), "EVIDENCE");
    assert.equal(criterionKind("Required cases and reasoning"), "EVIDENCE");
    assert.equal(criterionKind("Counterargument"), "COUNTER");
    assert.equal(criterionKind("Common mistakes avoided"), "MISTAKES");
    assert.equal(criterionKind("Writing and clarity"), "STYLE");
    assert.equal(criterionKind("Readability"), "STYLE");
    assert.equal(criterionKind("Something else"), "ACCURACY");
  });

  it("ranks a full answer above a thin one above a wrong one", () => {
    const [strong, okay, wrong] = [STRONG, OKAY, WRONG].map((answer) => grade(LOOPS, answer));
    assert.equal(strong.points, 5);
    assert.equal(strong.comment, "All criteria of the rubric are met.");
    assert.equal(okay.points < strong.points, true);
    assert.equal(wrong.points < okay.points, true);
    assert.equal(wrong.points <= 2.5, true);
  });

  it("gives points in half steps within the question's maximum, with a level per criterion", () => {
    for (const answer of [STRONG, OKAY, WRONG, "?", "x ".repeat(2000)]) {
      const draft = grade(LOOPS, answer);
      assert.equal(draft.points >= 0 && draft.points <= 5, true, answer.slice(0, 20));
      assert.equal(Number.isInteger(draft.points * 2), true);
      assert.deepEqual(
        draft.levels.map((l) => l.criterion),
        RUBRIC.map((c) => c.name)
      );
      assert.equal(draft.levels.every((l) => l.percent >= 0 && l.percent <= 100), true);
    }
  });

  it("is deterministic", () => {
    assert.deepEqual(grade(LOOPS, WRONG), grade(LOOPS, WRONG));
    assert.deepEqual(grade(CODE, RECURSIVE), grade(CODE, RECURSIVE));
  });

  it("shows the passage with the typical error and names the criterion (FR-050)", () => {
    const draft = grade(LOOPS, WRONG);
    assert.equal(WRONG.includes(draft.excerpt), true);
    assert.equal(draft.excerpt.length > 0, true);
    assert.match(draft.rationale, /^Concept accuracy: this passage shows a typical error/);
    assert.match(draft.comment, /Nested loops/);
    // A reason that supports the wrong result does not earn the reasoning points.
    const reasoning = draft.levels.find((l) => l.criterion === "Reasoning")!;
    assert.equal(reasoning.percent <= 30, true);
  });

  it("always quotes the excerpt verbatim from the answer", () => {
    const answers = [STRONG, OKAY, WRONG, RECURSIVE, "Realism is about power. Institutions help."];
    for (const answer of answers) {
      for (const question of [LOOPS, CODE]) {
        const { excerpt } = grade(question, answer);
        assert.equal(answer.includes(excerpt), true, `${question.type}: ${excerpt}`);
      }
    }
  });

  it("scores an empty answer zero and says so", () => {
    const draft = grade(LOOPS, "   ");
    assert.equal(draft.points, 0);
    assert.equal(draft.excerpt, "");
    assert.match(draft.comment, /No answer was submitted/);
    assert.equal(draft.levels.every((l) => l.percent === 0), true);
  });

  it("checks code against what the question asks, without running it", () => {
    const good = grade(CODE, RECURSIVE);
    assert.equal(good.points, 10);
    assert.match(good.rationale, /it was not run/);

    const loop = grade(CODE, "def sum_list(values):\n    total = 0\n    for v in values:\n        total = total + v\n    return total\n\nO(n)");
    assert.equal(loop.points <= 4, true);
    assert.match(loop.comment, /without a loop/);
    assert.match(loop.comment, /never calls itself/);
    assert.equal(loop.excerpt, "for v in values:");

    // The rubric names the empty list; a base case that misses it loses points there.
    const edge = grade(
      CODE,
      "def sum_list(values):\n    if len(values) == 1:\n        return values[0]\n    return values[0] + sum_list(values[1:])\n\nO(n)."
    );
    assert.equal(edge.points < good.points && edge.points > loop.points, true);
    assert.equal(edge.excerpt, "if len(values) == 1:");
    assert.match(edge.rationale, /empty list/);

    const prose = grade(CODE, "I would add the numbers one by one.");
    assert.equal(prose.points <= 3, true);
    assert.match(prose.comment, /contains no code/);
  });

  it("expects course resources only where the instructor's criterion asks for them", () => {
    const essay: GradingInput["question"] = {
      type: "WRITTEN",
      prompt: "Explain why nested loops cost more than loops written one after the other.",
      maxPoints: 20,
    };
    const answer =
      "Nested loops multiply their costs because the inner body runs once for every pass of the outer loop, so n passes of n steps give n times n. Loops written one after the other only add their costs, so two of them stay linear.";
    const withReasons = grade(essay, answer);
    const sources = RUBRIC.map((c) =>
      c.name === "Evidence from sources" ? { ...c, description: "Use the assigned readings." } : c
    );
    const withoutCitation = grade(essay, answer, sources);
    assert.equal(withoutCitation.points < withReasons.points, true);
    assert.match(withoutCitation.comment, /No course resource is cited/);
    const cited = grade(essay, `${answer} (Lecture 07, slide 12; Exercise sheet 4)`, sources);
    assert.equal(cited.points > withoutCitation.points, true);
  });

  it("looks for a counterargument when the rubric has that criterion", () => {
    const rubric = [
      { name: "Concept accuracy", description: "", weight: 60 },
      { name: "Counterargument", description: "", weight: 40 },
    ];
    const essay: GradingInput["question"] = { type: "WRITTEN", prompt: "Discuss nested loops.", maxPoints: 10 };
    const plain = "Nested loops multiply their costs, n times n, which is n^2.";
    const without = grade(essay, plain, rubric);
    const withOne = grade(
      essay,
      `${plain} However, critics would argue that the inner loop is often short, so the cost stays small in practice.`,
      rubric
    );
    assert.equal(withOne.points > without.points, true);
    assert.match(without.comment, /No counterargument/);
  });

  it("cuts an answer into sentences, and code into lines", () => {
    assert.deepEqual(passages("First idea. Second idea!\nThird.", false), [
      "First idea.",
      "Second idea!",
      "Third.",
    ]);
    assert.deepEqual(passages("def f(x):\n    return x\n\n", true), ["def f(x):", "return x"]);
  });
});

describe("answer summary (FR-051)", () => {
  it("is short and says what the answer touches on", () => {
    const summary = summarizeAnswer({ question: LOOPS, answer: WRONG, concepts: CONCEPTS });
    assert.match(summary, /^19 words in 2 sentences\./);
    assert.match(summary, /Opens with: “O\(2n\), which is O\(n\)\.”/);
    assert.match(summary, /Touches on Time complexity and Nested loops\./);
    assert.equal(/Recursion/.test(summary), false);
    assert.equal(summary.length < 420, true);
  });

  it("stays shorter than a longer answer and cuts quotes at a word", () => {
    const answer =
      "Realists say states cooperate only when it serves their own security, because no authority above them can enforce a promise. Institutions change that by sharing information. They also make cheating visible to every member, which lowers the risk of being exploited by a partner.";
    const summary = summarizeAnswer({ question: LOOPS, answer, concepts: [] });
    assert.equal(summary.length < answer.length, true);
    assert.match(summary, /^44 words in 3 sentences\./);
    // Each quote is a quarter of the answer at most and ends on a whole word.
    assert.match(summary, /Opens with: “Realists say states cooperate only when it serves their own…”/);
    assert.match(summary, /Ends with: “They also make cheating visible to every member, which lowers the…”/);
    // A short first sentence is quoted whole.
    assert.match(
      summarizeAnswer({
        question: LOOPS,
        answer: "The base case is the first line of the function. If it is missing the function returns 0.",
        concepts: [],
      }),
      /Opens with: “The base case is the first line of the function\.”/
    );
  });

  it("handles code and an empty answer", () => {
    assert.match(summarizeAnswer({ question: CODE, answer: RECURSIVE, concepts: CONCEPTS }), /^5 lines of code\./);
    assert.equal(
      summarizeAnswer({ question: LOOPS, answer: " ", concepts: CONCEPTS }),
      "The student did not answer this question."
    );
  });
});

describe("reviewing a correction (FR-052, FR-053)", () => {
  const questions = [
    { id: "q1", maxPoints: 5 },
    { id: "q2", maxPoints: 10 },
  ];
  const NOW = new Date(Date.UTC(2026, 10, 12, 12, 0));
  const past = new Date(NOW.getTime() - 3_600_000);
  const future = new Date(NOW.getTime() + 3_600_000);

  it("drafts only after the deadline and from an approved rubric (FR-049)", () => {
    const ready = { status: "PUBLISHED" as const, dueAt: past, rubricApprovedAt: past };
    assert.equal(draftingProblem(ready, NOW), null);
    assert.match(draftingProblem({ ...ready, dueAt: future }, NOW) ?? "", /after the submission deadline/);
    assert.match(draftingProblem({ ...ready, rubricApprovedAt: null }, NOW) ?? "", /Approve the grading rubric/);
    assert.match(draftingProblem({ ...ready, status: "DRAFT" }, NOW) ?? "", /not published/);
    assert.match(draftingProblem({ ...ready, dueAt: null }, NOW) ?? "", /not published/);
  });

  it("reads a score with a dot or a comma", () => {
    assert.equal(parseScore("4"), 4);
    assert.equal(parseScore(" 3.5 "), 3.5);
    assert.equal(parseScore("3,25"), 3.25);
    assert.equal(parseScore("0"), 0);
    for (const bad of ["", "-1", "four", "1.234", "1e3"]) {
      assert.equal(Number.isNaN(parseScore(bad)), true, bad);
    }
  });

  it("accepts revised scores within each question's maximum", () => {
    const result = cleanCorrections(
      [
        { questionId: "q2", points: "7,5", comment: "  Good base case.  " },
        { questionId: "q1", points: "0", comment: "" },
      ],
      questions
    );
    assert.deepEqual(result, {
      ok: true,
      corrections: [
        { questionId: "q1", points: 0, comment: "" },
        { questionId: "q2", points: 7.5, comment: "Good base case." },
      ],
    });
  });

  it("refuses a score above the maximum, a missing or foreign question and a long comment", () => {
    const row = (questionId: string, points: string, comment = "") => ({ questionId, points, comment });
    const high = cleanCorrections([row("q1", "5.5"), row("q2", "1")], questions);
    assert.deepEqual(high, { ok: false, error: "Give question 1 a score from 0 to 5." });
    const text = cleanCorrections([row("q1", "five"), row("q2", "1")], questions);
    assert.equal(!text.ok && /question 1/.test(text.error), true);
    const missing = cleanCorrections([row("q1", "5")], questions);
    assert.equal(!missing.ok && /Question 2 is missing/.test(missing.error), true);
    const foreign = cleanCorrections([row("q1", "5"), row("q2", "1"), row("other", "1")], questions);
    assert.equal(!foreign.ok && /not part of this assignment/.test(foreign.error), true);
    const long = cleanCorrections(
      [row("q1", "5", "x".repeat(MAX_GRADE_COMMENT + 1)), row("q2", "1")],
      questions
    );
    assert.equal(!long.ok && /under 1500 characters/.test(long.error), true);
  });

  it("adds up points and finds the excerpt in the answer", () => {
    assert.equal(sumPoints([2.5, null, 3.25, undefined]), 5.75);
    assert.equal(sumPoints([]), 0);
    assert.deepEqual(splitAtExcerpt("One. Two. Three.", "Two."), {
      before: "One. ",
      marked: "Two.",
      after: " Three.",
    });
    assert.equal(splitAtExcerpt("One. Two.", "Four."), null);
    assert.equal(splitAtExcerpt("One. Two.", ""), null);
  });
});

describe("stages of a correction (FR-054, FR-055 · NFR-17)", () => {
  const STAGES: GradeStage[] = ["NONE", "DRAFT", "APPROVED", "RELEASED"];
  const ACTIONS: GradeAction[] = ["DRAFT", "REVISE", "APPROVE", "REOPEN", "RELEASE"];
  const at = new Date(Date.UTC(2026, 10, 12, 10, 0));

  it("reads the stage from the stored status and release time", () => {
    assert.equal(gradeStage(null), "NONE");
    assert.equal(gradeStage(undefined), "NONE");
    assert.equal(gradeStage({ status: "DRAFT", releasedAt: null }), "DRAFT");
    assert.equal(gradeStage({ status: "APPROVED", releasedAt: null }), "APPROVED");
    assert.equal(gradeStage({ status: "APPROVED", releasedAt: at }), "RELEASED");
    // A release time on a draft cannot exist (the database refuses it); it would still read as a draft.
    assert.equal(gradeStage({ status: "DRAFT", releasedAt: at }), "DRAFT");
  });

  it("allows exactly these transitions", () => {
    const allowed = STAGES.flatMap((stage) =>
      ACTIONS.flatMap((action) => {
        const next = nextStage(stage, action);
        return next ? [`${stage} --${action}--> ${next}`] : [];
      })
    );
    assert.deepEqual(allowed, [
      "NONE --DRAFT--> DRAFT",
      "DRAFT --DRAFT--> DRAFT",
      "DRAFT --REVISE--> DRAFT",
      "DRAFT --APPROVE--> APPROVED",
      "APPROVED --REOPEN--> DRAFT",
      "APPROVED --RELEASE--> RELEASED",
    ]);
  });

  it("never publishes a proposed grade without an instructor's approval (NFR-17)", () => {
    // RELEASED is only reached by RELEASE from APPROVED …
    for (const stage of STAGES) {
      for (const action of ACTIONS) {
        if (nextStage(stage, action) === "RELEASED") {
          assert.deepEqual([stage, action], ["APPROVED", "RELEASE"]);
        }
        // … and APPROVED only by an instructor's APPROVE of a draft.
        if (nextStage(stage, action) === "APPROVED") {
          assert.deepEqual([stage, action], ["DRAFT", "APPROVE"]);
        }
      }
    }
    // Whatever the AI does (DRAFT, any number of times), the grade stays a draft.
    let stage: GradeStage = "NONE";
    for (let i = 0; i < 5; i += 1) stage = nextStage(stage, "DRAFT") ?? stage;
    assert.equal(stage, "DRAFT");
    assert.equal(nextStage("NONE", "RELEASE"), null);
    assert.equal(nextStage("DRAFT", "RELEASE"), null);
    // A released grade is final.
    assert.deepEqual(ACTIONS.map((action) => nextStage("RELEASED", action)), [null, null, null, null, null]);
  });

  it("shows a student released grades only (FR-054)", () => {
    assert.equal(visibleToStudent(null), false);
    assert.equal(visibleToStudent({ status: "DRAFT", releasedAt: null }), false);
    assert.equal(visibleToStudent({ status: "APPROVED", releasedAt: null }), false);
    assert.equal(visibleToStudent({ status: "DRAFT", releasedAt: at }), false);
    assert.equal(visibleToStudent({ status: "APPROVED", releasedAt: at }), true);
  });
});
