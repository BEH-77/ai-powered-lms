import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  CRITERIA_CLOSING,
  CRITERIA_FOLLOW_UP,
  criteriaKind,
  criteriaScript,
  nextCriteriaQuestion,
  proposeRubric,
} from "@/lib/ai/criteria";
import {
  MAX_CRITERIA,
  MAX_CRITERIA_MESSAGE,
  MAX_CRITERION_DESCRIPTION,
  cleanRubric,
  messageProblem,
  rubricState,
  type CriterionInput,
} from "@/lib/criteria";

const row = (name: string, weight: string, description = ""): CriterionInput => ({
  name,
  weight,
  description,
});
const WRITTEN = { questionTypes: ["WRITTEN"], conceptNames: ["Realism", "Liberal institutionalism"] };
const ANSWERS = [
  "Contrast realism and liberal institutionalism.",
  "Use assigned readings and one counterargument.",
  "Describing only one theory.",
  "Clarity counts a little.",
];

describe("grading-criteria conversation (FR-045)", () => {
  it("asks about code when at least half of the questions are code", () => {
    assert.equal(criteriaKind(["WRITTEN"]), "WRITTEN");
    assert.equal(criteriaKind(["SHORT", "WRITTEN", "CODE"]), "WRITTEN");
    assert.equal(criteriaKind(["CODE", "SHORT"]), "CODE");
    assert.equal(criteriaKind(["CODE"]), "CODE");
    assert.equal(criteriaKind([]), "WRITTEN");
  });

  it("starts by asking what a strong answer must contain, naming the linked concepts", () => {
    const first = nextCriteriaQuestion({ ...WRITTEN, instructorAnswers: 0 });
    assert.match(first, /^Which concepts must a strong answer contain\?/);
    assert.match(first, /linked to Realism and Liberal institutionalism\./);
    assert.equal(
      nextCriteriaQuestion({ questionTypes: ["WRITTEN"], conceptNames: [], instructorAnswers: 0 }),
      "Which concepts must a strong answer contain?"
    );
    assert.match(
      nextCriteriaQuestion({ questionTypes: ["CODE"], conceptNames: [], instructorAnswers: 0 }),
      /correct solution/
    );
  });

  it("asks each authoring question once, then closes, then keeps listening", () => {
    const script = criteriaScript("WRITTEN", WRITTEN.conceptNames);
    assert.equal(script.length, 4);
    assert.equal(new Set(script).size, 4);
    script.forEach((question, index) => {
      assert.equal(nextCriteriaQuestion({ ...WRITTEN, instructorAnswers: index }), question);
    });
    assert.equal(script[1], "What evidence or counterargument is expected?");
    assert.equal(nextCriteriaQuestion({ ...WRITTEN, instructorAnswers: 4 }), CRITERIA_CLOSING);
    assert.equal(nextCriteriaQuestion({ ...WRITTEN, instructorAnswers: 5 }), CRITERIA_FOLLOW_UP);
    assert.equal(nextCriteriaQuestion({ ...WRITTEN, instructorAnswers: 9 }), CRITERIA_FOLLOW_UP);
  });

  it("refuses an empty or oversized message", () => {
    assert.match(messageProblem("   ") ?? "", /Write your answer/);
    assert.equal(messageProblem("Use the readings."), null);
    assert.equal(messageProblem("x".repeat(MAX_CRITERIA_MESSAGE)), null);
    assert.match(messageProblem("x".repeat(MAX_CRITERIA_MESSAGE + 1)) ?? "", /under 2000/);
  });
});

describe("rubric proposal (FR-046)", () => {
  it("builds the rubric from the instructor's own answers", () => {
    const { criteria, requiredConcepts } = proposeRubric({ ...WRITTEN, answers: ANSWERS });
    assert.deepEqual(
      criteria.map((c) => [c.name, c.weight]),
      [
        ["Concept accuracy", 40],
        ["Evidence from sources", 30],
        ["Counterargument", 20],
        ["Writing and clarity", 10],
      ]
    );
    assert.match(criteria[0].description, /^Contrast realism and liberal institutionalism\./);
    assert.match(criteria[0].description, /Loses points for: Describing only one theory\./);
    assert.equal(criteria[1].description, ANSWERS[1]);
    assert.equal(criteria[3].description, ANSWERS[3]);
    assert.deepEqual(requiredConcepts, ["Realism", "Liberal institutionalism"]);
  });

  it("is a template with weights adding up to 100 before any answer", () => {
    for (const questionTypes of [["WRITTEN"], ["CODE"]]) {
      const { criteria } = proposeRubric({ questionTypes, conceptNames: [], answers: [] });
      assert.equal(criteria.length, 4);
      assert.equal(criteria.reduce((sum, c) => sum + c.weight, 0), 100);
      assert.equal(criteria.every((c) => c.description.length > 0), true);
      assert.equal(cleanRubric(criteria.map((c) => ({ ...c, weight: String(c.weight) }))).ok, true);
    }
    const written = proposeRubric({ questionTypes: ["WRITTEN"], conceptNames: [], answers: [] });
    assert.equal(written.criteria[2].name, "Reasoning");
    const code = proposeRubric({ questionTypes: ["CODE"], conceptNames: [], answers: [] });
    assert.deepEqual(
      code.criteria.map((c) => c.name),
      ["Correctness", "Required cases and reasoning", "Common mistakes avoided", "Readability"]
    );
  });

  it("uses a share the instructor names for writing, keeping the total at 100", () => {
    for (const share of [5, 15, 20, 33, 50]) {
      const answers = [...ANSWERS.slice(0, 3), `Writing should count for ${share}%.`];
      const { criteria } = proposeRubric({ ...WRITTEN, answers });
      assert.equal(criteria[3].weight, share);
      assert.equal(criteria.reduce((sum, c) => sum + c.weight, 0), 100, String(share));
      assert.equal(criteria.every((c) => c.weight >= 1), true);
    }
    // An implausible share is ignored.
    const odd = proposeRubric({ ...WRITTEN, answers: [...ANSWERS.slice(0, 3), "Maybe 90%?"] });
    assert.equal(odd.criteria[3].weight, 10);
  });

  it("requires the concepts the instructor named, or all linked ones when none is named", () => {
    const named = proposeRubric({ ...WRITTEN, answers: ["Only REALISM matters here."] });
    assert.deepEqual(named.requiredConcepts, ["Realism"]);
    const none = proposeRubric({ ...WRITTEN, answers: ["A clear thesis."] });
    assert.deepEqual(none.requiredConcepts, WRITTEN.conceptNames);
  });

  it("adds later requirements and keeps descriptions short", () => {
    const { criteria } = proposeRubric({
      ...WRITTEN,
      answers: [...ANSWERS, "Cite the page of each reading."],
    });
    assert.match(criteria[0].description, /Also: Cite the page of each reading\./);
    const long = proposeRubric({ ...WRITTEN, answers: ["x".repeat(900)] });
    assert.equal(long.criteria[0].description.length, MAX_CRITERION_DESCRIPTION);
    assert.equal(long.criteria[0].description.endsWith("…"), true);
  });
});

describe("approving a rubric (FR-046)", () => {
  it("accepts criteria whose weights add up to 100 and drops unnamed rows", () => {
    const result = cleanRubric([
      row("  Concept accuracy ", "40", " Explains both theories. "),
      row("Evidence", "30%"),
      row("", "", "left over"),
      row("Counterargument", "20"),
      row("Writing", "10"),
    ]);
    assert.deepEqual(result, {
      ok: true,
      criteria: [
        { name: "Concept accuracy", description: "Explains both theories.", weight: 40 },
        { name: "Evidence", description: "", weight: 30 },
        { name: "Counterargument", description: "", weight: 20 },
        { name: "Writing", description: "", weight: 10 },
      ],
    });
  });

  it("refuses weights that do not add up to 100", () => {
    const low = cleanRubric([row("Accuracy", "60"), row("Writing", "30")]);
    assert.deepEqual(low, {
      ok: false,
      error: "The weights add up to 90%. They must add up to 100%.",
    });
    const high = cleanRubric([row("Accuracy", "60"), row("Writing", "50")]);
    assert.equal(!high.ok && /add up to 110%/.test(high.error), true);
  });

  it("refuses a bad weight, a duplicate, an empty rubric and too many criteria", () => {
    for (const weight of ["", "0", "101", "ten", "12.5", "-5"]) {
      const result = cleanRubric([row("Accuracy", weight)]);
      assert.equal(!result.ok && /weight from 1 to 100/.test(result.error), true, weight);
    }
    const twice = cleanRubric([row("Accuracy", "50"), row("accuracy", "50")]);
    assert.equal(!twice.ok && /twice/.test(twice.error), true);
    const empty = cleanRubric([row("", "100")]);
    assert.equal(!empty.ok && /at least one criterion/.test(empty.error), true);
    const many = cleanRubric(
      Array.from({ length: MAX_CRITERIA + 1 }, (_, i) => row(`Criterion ${i + 1}`, "10"))
    );
    assert.equal(!many.ok && /at most 8 criteria/.test(many.error), true);
    const long = cleanRubric([row("Accuracy", "100", "x".repeat(MAX_CRITERION_DESCRIPTION + 1))]);
    assert.equal(!long.ok && /under 300 characters/.test(long.error), true);
  });

  it("knows when the conversation continued after the approval", () => {
    const approved = new Date(Date.UTC(2026, 10, 12, 10, 0));
    const before = new Date(approved.getTime() - 60_000);
    const later = new Date(approved.getTime() + 60_000);
    assert.equal(rubricState(null, before), "NONE");
    assert.equal(rubricState(approved, null), "APPROVED");
    assert.equal(rubricState(approved, before), "APPROVED");
    assert.equal(rubricState(approved, later), "OUTDATED");
  });
});
