import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import { historyPdfBlocks } from "@/lib/practice-history";
import { ratingFor } from "@/lib/rating";
import {
  getCheckComparisons,
  getPracticeHistory,
  getProgress,
  getStudyPlan,
} from "@/server/progress";
import { getStudentCourses } from "@/server/student-courses";
import { AMINE, SARA, demoCourse, demoUser, disconnect } from "./helpers";

describe("progress, study plan and practice log (FR-029 – FR-032)", () => {
  let amineId = "";
  let saraId = "";
  let dsaId = "";
  let irId = "";
  const now = new Date();

  before(async () => {
    amineId = (await demoUser(AMINE)).id;
    saraId = (await demoUser(SARA)).id;
    dsaId = (await demoCourse("CSC 2302")).id;
    irId = (await demoCourse("IR 1301")).id;
  });

  after(disconnect);

  it("ranks the study plan by weakness, emphasis and the next assessment (FR-030)", async () => {
    const { courses, upcoming } = await getStudentCourses(amineId, now);
    const course = courses.find((c) => c.courseId === dsaId)!;
    const plan = await getStudyPlan(
      course.concepts,
      upcoming.filter((item) => item.courseId === dsaId),
      now
    );
    const practice = plan.flatMap((step) => (step.kind === "PRACTICE" ? [step] : []));
    assert.equal(practice.length, 3);
    // Amine is weakest on Nested loops, which the instructor also emphasizes.
    assert.equal(practice[0].concept.name, "Nested loops");
    assert.equal(practice[0].minutes, 20);
    assert.equal(practice[0].concept.reasons.includes("emphasized by your instructor"), true);
    assert.equal(
      practice.every((step, i) => i === 0 || practice[i - 1].concept.priority >= step.concept.priority),
      true
    );
    // No Strong concept is on the plan.
    assert.equal(
      practice.every((step) => step.concept.mastery === null || ratingFor(step.concept.mastery) !== "STRONG"),
      true
    );
    // The source of the first concept is reviewed, and the plan ends with a re-check.
    const review = plan.find((step) => step.kind === "REVIEW");
    assert.equal(review?.kind === "REVIEW" && /Lecture \d+ .*slides? \d+/.test(review.source.label), true);
    const last = plan[plan.length - 1];
    assert.equal(last.kind, "RECHECK");
    assert.deepEqual(
      last.kind === "RECHECK" && last.conceptIds,
      practice.map((step) => step.concept.id)
    );
  });

  it("shows six weeks of mastery and the past measurements of each concept (FR-029)", async () => {
    const progress = await getProgress(amineId, dsaId, now);
    assert.equal(progress.weeks.length, 6);
    assert.equal(progress.weeks.every((w) => w.average !== null && w.rated === 5), true);
    // The seeded history rises over the six weeks.
    assert.equal(progress.weeks[5].average! > progress.weeks[0].average!, true);
    assert.equal(progress.concepts.length, 5);
    for (const concept of progress.concepts) {
      assert.equal(concept.weekly.length, 6);
      assert.equal(concept.measurements.length >= 6, true);
      assert.equal(
        concept.measurements.every((m, i, all) => i === 0 || all[i - 1].at >= m.at),
        true,
        "newest first"
      );
    }
  });

  it("highlights only the concepts that improved from Weak (FR-029)", async () => {
    const progress = await getProgress(amineId, dsaId, now);
    const byName = new Map(progress.concepts.map((c) => [c.name, c]));
    // Linked lists: 41 six weeks ago, Okay now. Nested loops: still Weak. Binary trees: never Weak.
    assert.equal(byName.get("Linked lists")!.trend.improvedFromWeak, true);
    assert.equal(byName.get("Linked lists")!.trend.note, "improved from Weak");
    assert.equal(byName.get("Nested loops")!.trend.improvedFromWeak, false);
    assert.equal(byName.get("Binary trees")!.trend.improvedFromWeak, false);
  });

  it("compares the previous and the latest check of a concept (FR-031)", async () => {
    const checks = await getCheckComparisons(amineId, dsaId);
    const time = checks.find((c) => c.conceptName === "Time complexity")!;
    assert.equal(time.checks >= 2, true);
    assert.equal(ratingFor(time.previous!), "WEAK");
    assert.equal(ratingFor(time.latest), "STRONG");
    assert.equal(time.direction, "UP");
    assert.equal(time.previousAt! < time.latestAt, true);
    const nested = checks.find((c) => c.conceptName === "Nested loops")!;
    assert.equal(nested.direction, "SAME");
    // Another course, or another student, has its own comparisons.
    assert.deepEqual(await getCheckComparisons(amineId, irId), []);
    const saras = await getCheckComparisons(saraId, irId);
    assert.equal(saras.find((c) => c.conceptName === "Realism")?.direction, "UP");
  });

  it("lists the student's own sessions with answers and hints (FR-032, NFR-07)", async () => {
    const history = await getPracticeHistory(amineId);
    const ids = history.map((s) => s.id);
    assert.equal(ids.includes("seed-practice-amine-nested-loops-1"), true);
    assert.equal(ids.includes("seed-check-amine-dsa-1"), true);
    assert.equal(ids.some((id) => id.includes("sara")), false);
    assert.equal(
      history.every((s, i) => i === 0 || history[i - 1].startedAt >= s.startedAt),
      true,
      "newest first"
    );

    const practice = history.find((s) => s.id === "seed-practice-amine-nested-loops-1")!;
    assert.equal(practice.kind, "PRACTICE");
    assert.deepEqual(practice.conceptNames, ["Nested loops"]);
    assert.equal(practice.attempts.length, 7);
    assert.equal(practice.hints.length, 2);

    const text = historyPdfBlocks({ studentName: "Amine Tazi", sessions: history, now })
      .map((b) => ("text" in b ? b.text : ""))
      .join("\n");
    assert.match(text, /Practice: Nested loops/);
    assert.match(text, /Understanding check: Time complexity, Nested loops/);
    assert.match(text, /Hint used: /);
    assert.equal(text.includes("Security dilemma"), false);

    assert.equal((await getPracticeHistory(amineId, 2)).length, 2);
  });
});
