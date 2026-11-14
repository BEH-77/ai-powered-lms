import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import { parseScores } from "@/lib/assessments";
import { db } from "@/lib/db";
import { parseRoster } from "@/lib/roster";
import {
  createAssessment,
  getAssessmentAdmin,
  getStudentBreakdown,
  importScores,
  releaseAssessment,
  releasedAssessmentsFor,
  saveQuestionMapping,
} from "@/server/assessments";
import { addConcept, publishConcepts } from "@/server/concepts";
import { createCourse, importRoster } from "@/server/course-setup";
import {
  AMINE,
  LEILA,
  TEST_EMAIL_DOMAIN,
  cleanUpTestData,
  demoCourse,
  demoUser,
  disconnect,
} from "./helpers";

const student = (n: number) => `s${n}${TEST_EMAIL_DOMAIN}`;

describe("assessment import, mapping, release and student view (FR-019–FR-021)", () => {
  let courseId = "";
  let sectionA = "";
  let sectionB = "";
  let quizA = "";
  let quizB = "";
  let conceptIds: string[] = [];

  before(async () => {
    await cleanUpTestData();
    const leila = await demoUser(LEILA);
    const created = await createCourse(leila.id, {
      code: "ZZT 4004",
      title: "Assessment test course",
      term: "Fall 2026",
      sections: ["Section A", "Section B"],
    });
    assert.equal(created.ok, true);
    if (!created.ok) return;
    courseId = created.courseId;
    const sections = await db.section.findMany({ where: { courseId }, orderBy: { name: "asc" } });
    [sectionA, sectionB] = sections.map((s) => s.id);

    // Six students in Section A (aggregates allowed), two in Section B (hidden).
    const roster = [
      "email,name,section",
      ...[1, 2, 3, 4, 5, 6].map((n) => `${student(n)},Student ${n},A`),
      ...[7, 8].map((n) => `${student(n)},Student ${n},B`),
    ].join("\n");
    await importRoster(courseId, sectionA, parseRoster(roster).rows);

    await addConcept(courseId, { name: "Nested loops", description: "" });
    await addConcept(courseId, { name: "Recursion", description: "" });
    await publishConcepts(courseId);
    conceptIds = (
      await db.concept.findMany({ where: { courseId }, orderBy: { name: "asc" } })
    ).map((c) => c.id);
  });

  after(async () => {
    await cleanUpTestData();
    await disconnect();
  });

  it("creates an assessment for a section of the course", async () => {
    const when = new Date(Date.now() - 86_400_000);
    const a = await createAssessment(courseId, { title: "Quiz A", sectionId: sectionA, scheduledAt: when });
    const b = await createAssessment(courseId, { title: "Quiz B", sectionId: sectionB, scheduledAt: when });
    assert.equal(a.ok && b.ok, true);
    if (a.ok) quizA = a.assessmentId;
    if (b.ok) quizB = b.assessmentId;

    const other = await demoCourse("CSC 2302");
    const wrong = await createAssessment(courseId, {
      title: "Quiz X",
      sectionId: other.sections[0].id,
      scheduledAt: when,
    });
    assert.equal(wrong.ok, false);
  });

  it("imports scores, creating one question per column", async () => {
    const csv = [
      "email,Q1,Q2,Q3",
      "max,4,4,2",
      `${student(1)},4,1,2`,
      `${student(2)},3,0,1`,
      `${student(3)},4,2,2`,
      `${student(4)},2,1,0`,
      `${student(5)},4,4,2`,
      `${student(6)},1,0,1`,
      `${student(7)},4,4,2`, // Section B: not in this assessment's section
      `${AMINE},4,4,2`, // not enrolled in this course
      `${student(2)}x,9,9,9`,
    ].join("\n");
    const result = await importScores(courseId, quizA, parseScores(csv));
    assert.equal(result.ok, true);
    if (!result.ok) return;
    assert.match(result.message, /6 students on 3 questions/);
    assert.equal(result.problems.length, 3);

    const admin = await getAssessmentAdmin(courseId, quizA);
    assert.equal(admin?.studentsWithScores, 6);
    assert.deepEqual(
      admin?.questions.map((q) => [q.label, q.maxPoints, q.conceptId]),
      [
        ["Q1", 4, null],
        ["Q2", 4, null],
        ["Q3", 2, null],
      ]
    );
    // (4+3+4+2+4+1) / (6 × 4) = 75%
    assert.equal(admin?.questions[0].averagePercent, 75);
  });

  it("rejects a score above the maximum", async () => {
    const result = await importScores(
      courseId,
      quizA,
      parseScores(`email,Q1,Q2,Q3\n${student(1)},5,1,2`)
    );
    assert.equal(result.ok, true);
    if (result.ok) assert.match(result.problems[0], /more than the maximum on Q1/);
    const admin = await getAssessmentAdmin(courseId, quizA);
    assert.equal(admin?.questions[0].averagePercent, 75);
  });

  it("cannot be released before every question is mapped to a concept", async () => {
    assert.equal((await releaseAssessment(courseId, quizA)).ok, false);
    const admin = await getAssessmentAdmin(courseId, quizA);
    const [nested, recursion] = conceptIds;
    const foreign = await db.concept.findFirstOrThrow({ where: { name: "Realism" } });
    const bad = await saveQuestionMapping(courseId, quizA, [
      { questionId: admin!.questions[0].id, conceptId: foreign.id, maxPoints: 4 },
    ]);
    assert.equal(bad.ok, false);

    const saved = await saveQuestionMapping(courseId, quizA, [
      { questionId: admin!.questions[0].id, conceptId: nested, maxPoints: 4 },
      { questionId: admin!.questions[1].id, conceptId: nested, maxPoints: 4 },
      { questionId: admin!.questions[2].id, conceptId: recursion, maxPoints: 2 },
    ]);
    assert.equal(saved.ok, true);
  });

  it("hides results from students until the instructor releases them", async () => {
    const s1 = await demoUser(student(1));
    assert.equal(await getStudentBreakdown(s1.id, quizA), null);
    assert.deepEqual(await releasedAssessmentsFor(s1.id), []);

    const released = await releaseAssessment(courseId, quizA);
    assert.equal(released.ok, true);
    assert.equal((await releaseAssessment(courseId, quizA)).ok, false);
    assert.equal((await releasedAssessmentsFor(s1.id)).length, 1);
  });

  it("shows a student their own points lost, rating and reason per concept", async () => {
    const s1 = await demoUser(student(1));
    const result = await getStudentBreakdown(s1.id, quizA);
    assert.equal(result?.percent, 70);
    assert.deepEqual(
      result?.rows.map((r) => [r.conceptName, r.lost, r.max, r.percent, r.reason]),
      [
        ["Nested loops", 3, 8, 63, "One step mixed up"],
        ["Recursion", 0, 2, 100, "All correct"],
      ]
    );
    // Section average on nested loops: 26 of 48 points = 54%, shown for six students.
    assert.equal(result?.sectionAggregateShown, true);
    assert.equal(result?.rows[0].sectionPercent, 54);
  });

  it("locks scores and mapping after release", async () => {
    const again = await importScores(courseId, quizA, parseScores(`email,Q1\n${student(1)},0`));
    assert.equal(again.ok, false);
    const admin = await getAssessmentAdmin(courseId, quizA);
    const remap = await saveQuestionMapping(courseId, quizA, [
      { questionId: admin!.questions[0].id, conceptId: conceptIds[1], maxPoints: 4 },
    ]);
    assert.equal(remap.ok, false);
  });

  it("keeps results private: other sections and other students get nothing (NFR-07)", async () => {
    const s7 = await demoUser(student(7));
    const amine = await demoUser(AMINE);
    assert.equal(await getStudentBreakdown(s7.id, quizA), null);
    assert.equal(await getStudentBreakdown(amine.id, quizA), null);
  });

  it("hides section percentages for groups under five (FR-021, NFR-11)", async () => {
    const csv = `email,Q1\nmax,10\n${student(7)},6\n${student(8)},9`;
    assert.equal((await importScores(courseId, quizB, parseScores(csv))).ok, true);
    const admin = await getAssessmentAdmin(courseId, quizB);
    assert.equal(admin?.questions[0].averagePercent, null);
    await saveQuestionMapping(courseId, quizB, [
      { questionId: admin!.questions[0].id, conceptId: conceptIds[0], maxPoints: 10 },
    ]);
    assert.equal((await releaseAssessment(courseId, quizB)).ok, true);

    const s7 = await demoUser(student(7));
    const result = await getStudentBreakdown(s7.id, quizB);
    assert.equal(result?.percent, 60);
    assert.equal(result?.sectionAggregateShown, false);
    assert.equal(result?.rows[0].sectionPercent, null);
  });
});
