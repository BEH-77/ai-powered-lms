import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import { db } from "@/lib/db";
import { createAssignment, publishAssignment, saveAssignment } from "@/server/assignments";
import { saveRubric } from "@/server/criteria";
import {
  countDraftGrades,
  countGradesToRelease,
  draftGrades,
  getGradingView,
  getReleaseView,
  gradingOverview,
  releaseGrades,
  reopenCorrection,
  saveCorrection,
  summarizeAnswer,
} from "@/server/grading";
import { getClassOverview } from "@/server/insights";
import { getInstructorCourses, getReviewQueue } from "@/server/instructor-courses";
import { getStudentAssignment, saveSubmission, studentAssignments } from "@/server/submissions";
import {
  HASSAN,
  LEILA,
  SARA,
  TEST_COURSE_PREFIX,
  TEST_EMAIL_DOMAIN,
  cleanUpTestData,
  demoCourse,
  demoUser,
  disconnect,
} from "./helpers";

const LINA = "lina.amrani@schola.test";
const RANIA = "rania.benjelloun@schola.test";
/** Assignments created by this test start with this marker and are deleted afterwards. */
const MARK = "ZZT";
const DAY_MS = 86_400_000;
const RUBRIC = [
  { name: "Concept accuracy", weight: "50", description: "Both theories are explained." },
  { name: "Evidence from sources", weight: "30", description: "Use the assigned readings." },
  { name: "Writing and clarity", weight: "20", description: "" },
];
const GOOD =
  "Realists say states cooperate only when it serves their own security, because no authority above them can enforce a promise (Reading 4, p. 3). Liberal institutionalists argue that institutions share information and make cheating visible (Lecture 6, slide 5).";
const THIN = "Realism is about power.";

describe("draft AI grading and review (FR-049 – FR-053 · NFR-05, NFR-13)", () => {
  let leilaId = "";
  let hassanId = "";
  let saraId = "";
  let linaId = "";
  let raniaId = "";
  let irId = "";
  let irSection = "";
  let introId = "";
  let realismId = "";
  let institutionsId = "";

  /**
   * A published assignment in IR 1301 with two questions. Sara and Lina
   * submit, Rania only saves a draft. `late` is a moment after its deadline.
   */
  async function closed(options: { rubric?: boolean } = {}) {
    const dueAt = new Date(Date.now() + DAY_MS);
    const created = await createAssignment(irId, leilaId, { title: `${MARK} Graded paper` });
    assert.equal(created.ok, true);
    const id = created.ok ? created.assignmentId : "";
    const saved = await saveAssignment(irId, id, {
      title: `${MARK} Graded paper`,
      instructions: "",
      dueAt,
      sectionId: irSection,
      questions: [
        {
          id: null,
          type: "WRITTEN",
          prompt: "Compare realism and liberal institutionalism.",
          points: "15",
          conceptId: realismId,
        },
        { id: null, type: "SHORT", prompt: "Name one institution.", points: "5" },
      ],
      materialIds: [],
      conceptIds: [realismId, institutionsId],
    });
    assert.equal(saved.ok, true);
    assert.equal((await publishAssignment(irId, id)).ok, true);
    if (options.rubric !== false) {
      const rubric = await saveRubric(irId, id, leilaId, {
        criteria: RUBRIC,
        requiredConceptIds: [realismId, institutionsId],
      });
      assert.equal(rubric.ok, true);
    }
    const [q1, q2] = (
      await db.assignmentQuestion.findMany({ where: { assignmentId: id }, orderBy: { position: "asc" } })
    ).map((q) => q.id);
    const answer = (text: string, second = "") => [
      { questionId: q1, text },
      { questionId: q2, text: second },
    ];
    assert.equal((await saveSubmission(saraId, id, answer(GOOD, "The United Nations."), { submit: true })).ok, true);
    assert.equal((await saveSubmission(linaId, id, answer(THIN), { submit: true })).ok, true);
    assert.equal((await saveSubmission(raniaId, id, answer("Not finished"), { submit: false })).ok, true);
    const submission = async (studentId: string) =>
      (
        await db.submission.findUniqueOrThrow({
          where: { assignmentId_studentId: { assignmentId: id, studentId } },
        })
      ).id;
    return {
      id,
      q1,
      q2,
      late: new Date(dueAt.getTime() + 60_000),
      sara: await submission(saraId),
      lina: await submission(linaId),
      rania: await submission(raniaId),
    };
  }

  const itemsOf = (submissionId: string) =>
    db.gradeItem.findMany({
      where: { grade: { submissionId } },
      orderBy: { question: { position: "asc" } },
    });

  before(async () => {
    [leilaId, hassanId, saraId, linaId, raniaId] = await Promise.all(
      [LEILA, HASSAN, SARA, LINA, RANIA].map(async (email) => (await demoUser(email)).id)
    );
    const ir = await demoCourse("IR 1301");
    irId = ir.id;
    irSection = ir.sections[0].id;
    introId = (await demoCourse("CSC 1401")).id;
    const concept = async (name: string) =>
      (await db.concept.findFirstOrThrow({ where: { courseId: irId, name } })).id;
    realismId = await concept("Realism");
    institutionsId = await concept("Liberal institutionalism");
    // Leftovers of an interrupted run.
    await db.assignment.deleteMany({ where: { title: { startsWith: MARK } } });
    await cleanUpTestData();
  });

  after(async () => {
    await db.assignment.deleteMany({ where: { title: { startsWith: MARK } } });
    await cleanUpTestData();
    await disconnect();
  });

  it("drafts only after the deadline and from an approved rubric (FR-049)", async () => {
    const open = await closed();
    const early = await draftGrades(irId, open.id);
    assert.deepEqual(early, {
      ok: false,
      error: "Draft corrections are made after the submission deadline.",
    });
    assert.equal(await db.grade.count({ where: { submission: { assignmentId: open.id } } }), 0);
    assert.match((await getGradingView(leilaId, open.id))!.blocked ?? "", /after the submission deadline/);

    const bare = await closed({ rubric: false });
    const noRubric = await draftGrades(irId, bare.id, {}, bare.late);
    assert.equal(!noRubric.ok && /Approve the grading rubric first/.test(noRubric.error), true);
    assert.equal(await db.grade.count({ where: { submission: { assignmentId: bare.id } } }), 0);
  });

  it("drafts a correction with evidence for every submitted submission (FR-049, FR-050)", async () => {
    const a = await closed();
    const result = await draftGrades(irId, a.id, {}, a.late);
    assert.equal(result.ok, true);
    assert.equal(result.drafted, 2);
    // Rania only saved a draft: nothing is corrected for her.
    assert.equal(await db.grade.count({ where: { submissionId: a.rania } }), 0);

    const view = (await getGradingView(leilaId, a.id, a.sara, a.late))!;
    assert.equal(view.blocked, null);
    assert.deepEqual(view.counts, { submitted: 2, uncorrected: 0, drafts: 2, approved: 0 });
    assert.equal(view.assignment.maxPoints, 20);
    assert.deepEqual(
      view.submissions.map((s) => [s.studentName, s.status]),
      [
        ["Lina Amrani", "DRAFT"],
        ["Sara Idrissi", "DRAFT"],
      ]
    );
    const sara = view.selected!;
    assert.equal(sara.studentName, "Sara Idrissi");
    assert.equal(sara.position, 2);
    assert.equal(sara.status, "DRAFT");
    assert.equal(sara.items.length, 2);
    for (const item of sara.items) {
      const correction = item.correction!;
      assert.equal(correction.aiPoints >= 0 && correction.aiPoints <= item.maxPoints, true);
      assert.equal(correction.rationale.length > 10, true);
      assert.equal(correction.aiComment.length > 10, true);
      // The excerpt is a passage of this student's own answer.
      assert.equal(correction.excerpt.length > 0, true);
      assert.equal(item.answer.includes(correction.excerpt), true);
      // Nothing is decided by the instructor yet.
      assert.equal(correction.finalPoints, null);
      assert.equal(correction.finalComment, null);
      assert.equal(correction.summary, null);
    }
    // Until revised, the final score shown is the AI's.
    assert.equal(sara.finalScore, sara.aiScore);

    // The fuller, cited answer scores above the one-line answer; an empty answer scores zero.
    const lina = (await getGradingView(leilaId, a.id, a.lina, a.late))!.selected!;
    assert.equal(sara.aiScore! > lina.aiScore!, true);
    assert.equal(lina.items[1].correction!.aiPoints, 0);
    assert.equal(lina.items[1].correction!.excerpt, "");

    // Drafting again changes nothing.
    const again = await draftGrades(irId, a.id, {}, a.late);
    assert.equal(again.ok && again.drafted, 0);
    assert.equal(again.ok && /already has a correction/.test(again.message), true);
  });

  it("stores the instructor's revised score next to the AI's and approves at once (FR-052, FR-053, NFR-13)", async () => {
    const a = await closed();
    await draftGrades(irId, a.id, {}, a.late);
    const before = await itemsOf(a.sara);
    const rows = (first: string, comment = "Reviewed.") => [
      { questionId: a.q1, points: first, comment },
      { questionId: a.q2, points: "4", comment: "" },
    ];

    const tooHigh = await saveCorrection(irId, a.id, a.sara, leilaId, rows("15.5"), { approve: true });
    assert.deepEqual(tooHigh, { ok: false, error: "Give question 1 a score from 0 to 15." });
    const partial = await saveCorrection(
      irId,
      a.id,
      a.sara,
      leilaId,
      [{ questionId: a.q1, points: "10", comment: "" }],
      { approve: true }
    );
    assert.equal(!partial.ok && /Question 2 is missing/.test(partial.error), true);
    assert.equal((await db.grade.findUniqueOrThrow({ where: { submissionId: a.sara } })).status, "DRAFT");

    // Saving keeps it a draft.
    const saved = await saveCorrection(irId, a.id, a.sara, leilaId, rows("12,5"), { approve: false });
    assert.equal(saved.ok && /still a draft/.test(saved.message), true);
    let grade = await db.grade.findUniqueOrThrow({ where: { submissionId: a.sara } });
    assert.equal(grade.status, "DRAFT");
    assert.equal(grade.approvedAt, null);

    // Approving is one write: status, time and approver are there on the next read.
    const approved = await saveCorrection(irId, a.id, a.sara, leilaId, rows("13", "Well argued."), {
      approve: true,
    });
    assert.equal(approved.ok && /Correction approved for Sara Idrissi: 17 points/.test(approved.message), true);
    grade = await db.grade.findUniqueOrThrow({ where: { submissionId: a.sara } });
    assert.equal(grade.status, "APPROVED");
    assert.equal(grade.approvedById, leilaId);
    assert.notEqual(grade.approvedAt, null);

    const items = await itemsOf(a.sara);
    assert.deepEqual(
      items.map((i) => [i.finalPoints, i.finalComment]),
      [
        [13, "Well argued."],
        [4, ""],
      ]
    );
    // FR-053: the AI's own score, comment, rationale and excerpt are exactly as drafted.
    assert.deepEqual(
      items.map((i) => [i.aiPoints, i.aiComment, i.rationale, i.excerpt]),
      before.map((i) => [i.aiPoints, i.aiComment, i.rationale, i.excerpt])
    );
    const view = (await getGradingView(leilaId, a.id, a.sara, a.late))!;
    assert.equal(view.selected!.finalScore, 17);
    assert.equal(view.selected!.aiScore, before[0].aiPoints + before[1].aiPoints);
    assert.equal(view.selected!.approvedBy, "Dr. Leila Benali");
    assert.deepEqual(view.counts, { submitted: 2, uncorrected: 0, drafts: 1, approved: 1 });
    // Without a submission asked for, the review opens the next draft.
    assert.equal((await getGradingView(leilaId, a.id, undefined, a.late))!.selected!.id, a.lina);

    // An approved correction is locked until it is reopened.
    const locked = await saveCorrection(irId, a.id, a.sara, leilaId, rows("1"), { approve: false });
    assert.deepEqual(locked, {
      ok: false,
      error: "This correction is approved. Reopen it to change it.",
    });
    assert.equal((await reopenCorrection(irId, a.id, a.sara)).ok, true);
    grade = await db.grade.findUniqueOrThrow({ where: { submissionId: a.sara } });
    assert.equal(grade.status, "DRAFT");
    assert.equal(grade.approvedAt, null);
    assert.equal(grade.approvedById, null);
    assert.equal((await reopenCorrection(irId, a.id, a.sara)).ok, false);
    // The instructor's values are kept while it is a draft again.
    assert.equal((await itemsOf(a.sara))[0].finalPoints, 13);
  });

  it("redrafts unapproved corrections only, and says when the rubric changed", async () => {
    const a = await closed();
    await draftGrades(irId, a.id, {}, a.late);
    await saveCorrection(
      irId,
      a.id,
      a.sara,
      leilaId,
      [
        { questionId: a.q1, points: "14", comment: "Approved before the change." },
        { questionId: a.q2, points: "5", comment: "" },
      ],
      { approve: true }
    );
    assert.equal((await getGradingView(leilaId, a.id, undefined, a.late))!.rubricChanged, false);

    // The instructor approves a different rubric afterwards.
    await saveRubric(irId, a.id, leilaId, {
      criteria: [{ name: "Concept accuracy", weight: "100", description: "" }],
      requiredConceptIds: [realismId],
    });
    // saveRubric stamps the real clock, but this test's drafts were "made" after a
    // deadline that is still ahead: place the new approval one hour after them.
    await db.assignment.update({
      where: { id: a.id },
      data: { rubricApprovedAt: new Date(a.late.getTime() + 3_600_000) },
    });
    assert.equal((await getGradingView(leilaId, a.id, undefined, a.late))!.rubricChanged, true);

    const linaBefore = await itemsOf(a.lina);
    const later = new Date(a.late.getTime() + DAY_MS);
    const result = await draftGrades(irId, a.id, { redraft: true }, later);
    assert.equal(result.ok && result.drafted, 1);
    // Lina's draft was made again from the new rubric …
    const lina = await db.grade.findUniqueOrThrow({ where: { submissionId: a.lina } });
    assert.equal(lina.generatedAt.getTime(), later.getTime());
    assert.equal(lina.status, "DRAFT");
    assert.notDeepEqual(
      (await itemsOf(a.lina)).map((i) => i.aiComment),
      linaBefore.map((i) => i.aiComment)
    );
    // … and Sara's approved correction is untouched.
    const sara = await db.grade.findUniqueOrThrow({ where: { submissionId: a.sara } });
    assert.equal(sara.status, "APPROVED");
    assert.equal(sara.generatedAt.getTime(), a.late.getTime());
    assert.equal((await itemsOf(a.sara))[0].finalComment, "Approved before the change.");
    assert.equal((await getGradingView(leilaId, a.id, undefined, later))!.rubricChanged, false);
  });

  it("keeps a concise summary of an answer once it is asked for (FR-051)", async () => {
    const a = await closed();
    const early = await summarizeAnswer(irId, a.id, a.sara, a.q1);
    assert.equal(!early.ok && /no draft correction/.test(early.error), true);
    await draftGrades(irId, a.id, {}, a.late);
    assert.equal((await summarizeAnswer(irId, a.id, a.sara, a.q1)).ok, true);
    const [first, second] = await itemsOf(a.sara);
    assert.match(first.summary ?? "", /words in 2 sentences\./);
    assert.match(first.summary ?? "", /Touches on Realism and Liberal institutionalism\./);
    assert.equal(first.summary!.length < GOOD.length, true);
    assert.equal(second.summary, null);
    const view = (await getGradingView(leilaId, a.id, a.sara, a.late))!;
    assert.equal(view.selected!.items[0].correction!.summary, first.summary);
  });

  it("is closed to instructors of other courses (NFR-08)", async () => {
    const a = await closed();
    await draftGrades(irId, a.id, {}, a.late);
    assert.equal(await getGradingView(hassanId, a.id), null);
    // Through a course the assignment does not belong to, nothing is found or written.
    assert.deepEqual(await draftGrades(introId, a.id, { redraft: true }, a.late), {
      ok: false,
      error: "Assignment not found.",
    });
    const rows = [
      { questionId: a.q1, points: "0", comment: "Hijack" },
      { questionId: a.q2, points: "0", comment: "" },
    ];
    const wrong = await saveCorrection(introId, a.id, a.sara, hassanId, rows, { approve: true });
    assert.equal(!wrong.ok && /no draft correction for this submission/.test(wrong.error), true);
    assert.equal((await reopenCorrection(introId, a.id, a.sara)).ok, false);
    assert.equal((await summarizeAnswer(introId, a.id, a.sara, a.q1)).ok, false);
    const grade = await db.grade.findUniqueOrThrow({ where: { submissionId: a.sara } });
    assert.equal(grade.status, "DRAFT");
    assert.equal((await itemsOf(a.sara)).every((i) => i.finalPoints === null && i.summary === null), true);
    // A submission of another assignment cannot be approved through this one.
    const other = await closed();
    await draftGrades(irId, other.id, {}, other.late);
    const crossed = await saveCorrection(irId, a.id, other.sara, leilaId, rows, { approve: true });
    assert.equal(crossed.ok, false);
  });

  it("releases approved corrections only; drafts stay private (FR-054, FR-055, NFR-17)", async () => {
    const a = await closed();
    await draftGrades(irId, a.id, {}, a.late);
    const ai = await itemsOf(a.sara);
    const approve = (submissionId: string, first: string, comment: string) =>
      saveCorrection(
        irId,
        a.id,
        submissionId,
        leilaId,
        [
          { questionId: a.q1, points: first, comment },
          { questionId: a.q2, points: "4", comment: "" },
        ],
        { approve: true }
      );
    assert.equal((await approve(a.sara, "13", "Well argued.")).ok, true);

    // Approved is not released: the student still sees no grade.
    let sara = (await getStudentAssignment(saraId, a.id, a.late))!;
    assert.equal(sara.grade, null);
    assert.equal(sara.state, "CLOSED");
    assert.equal(sara.questions.every((q) => q.grade === null), true);
    assert.equal((await studentAssignments(saraId, a.late)).find((r) => r.id === a.id)!.score, null);

    const before = (await getReleaseView(leilaId, a.id))!;
    assert.deepEqual(before.counts, {
      received: 2,
      drafted: 2,
      approved: 1,
      awaiting: 1,
      drafts: 1,
      undrafted: 0,
      ready: 1,
      released: 0,
    });
    assert.deepEqual(
      before.ready.map((r) => [r.studentName, r.finalScore]),
      [["Sara Idrissi", 17]]
    );
    assert.equal(before.lastReleasedAt, null);

    // Through a course the assignment does not belong to, nothing is released.
    assert.deepEqual(await releaseGrades(introId, a.id, leilaId), {
      ok: false,
      error: "Assignment not found.",
    });
    assert.equal(await getReleaseView(hassanId, a.id), null);
    assert.equal(await db.grade.count({ where: { releasedAt: { not: null }, submission: { assignmentId: a.id } } }), 0);

    const releasedAt = new Date(a.late.getTime() + 3_600_000);
    const release = await releaseGrades(irId, a.id, leilaId, releasedAt);
    assert.equal(release.ok && release.released, 1);
    assert.equal(release.ok && /1 approved grade of .* released to the student\. 1 draft remains private\./.test(release.message), true);

    // Sara sees the instructor's final score and comment — nothing of the AI draft.
    sara = (await getStudentAssignment(saraId, a.id, a.late))!;
    assert.equal(sara.state, "GRADED");
    assert.deepEqual(sara.grade, { releasedAt, score: 17 });
    assert.deepEqual(
      sara.questions.map((q) => q.grade && [q.grade.points, q.grade.comment]),
      [
        [13, "Well argued."],
        [4, ""],
      ]
    );
    const shown = JSON.stringify(sara);
    assert.equal(shown.includes(ai[0].rationale), false);
    assert.equal(shown.includes(ai[0].aiComment), false);
    assert.equal(/aiPoints|aiComment|rationale|excerpt/.test(shown), false);
    const row = (await studentAssignments(saraId, a.late)).find((r) => r.id === a.id)!;
    assert.deepEqual([row.state, row.score, row.points], ["GRADED", 17, 20]);

    // Lina's correction is still a draft: it is not released and she sees nothing.
    const linaGrade = await db.grade.findUniqueOrThrow({ where: { submissionId: a.lina } });
    assert.deepEqual([linaGrade.status, linaGrade.releasedAt], ["DRAFT", null]);
    const lina = (await getStudentAssignment(linaId, a.id, a.late))!;
    assert.equal(lina.grade, null);
    assert.equal(lina.state, "CLOSED");
    assert.equal(lina.questions.every((q) => q.grade === null), true);

    // Nothing more to release until another correction is approved.
    const again = await releaseGrades(irId, a.id, leilaId);
    assert.equal(!again.ok && /No approved correction is waiting for release/.test(again.error), true);

    // A released grade is final: no reopening, no revising, no redrafting.
    const reopened = await reopenCorrection(irId, a.id, a.sara);
    assert.deepEqual(reopened, {
      ok: false,
      error: "This grade is released to the student and can no longer be changed.",
    });
    assert.equal((await approve(a.sara, "1", "Changed")).ok, false);
    const redraft = await draftGrades(irId, a.id, { redraft: true }, new Date(a.late.getTime() + DAY_MS));
    assert.equal(redraft.ok && redraft.drafted, 1);
    const saraGrade = await db.grade.findUniqueOrThrow({ where: { submissionId: a.sara } });
    assert.deepEqual(
      [saraGrade.status, saraGrade.releasedAt?.getTime(), saraGrade.releasedById],
      ["APPROVED", releasedAt.getTime(), leilaId]
    );
    assert.equal((await itemsOf(a.sara))[0].finalPoints, 13);

    const review = (await getGradingView(leilaId, a.id, a.sara, a.late))!;
    assert.equal(review.selected!.stage, "RELEASED");
    assert.deepEqual(review.release, { ready: 0, released: 1 });
    assert.deepEqual(
      review.submissions.map((s) => s.stage),
      ["DRAFT", "RELEASED"]
    );

    // The second correction is approved and released later.
    assert.equal((await approve(a.lina, "3", "Too short.")).ok, true);
    const second = await releaseGrades(irId, a.id, leilaId, new Date(releasedAt.getTime() + DAY_MS));
    assert.equal(second.ok && second.released, 1);
    assert.equal(second.ok && /private/.test(second.message), false);
    const after = (await getReleaseView(leilaId, a.id))!;
    assert.deepEqual(
      [after.counts.approved, after.counts.awaiting, after.counts.ready, after.counts.released],
      [2, 0, 0, 2]
    );
    // Sara's release time did not move.
    assert.equal(
      (await db.grade.findUniqueOrThrow({ where: { submissionId: a.sara } })).releasedAt?.getTime(),
      releasedAt.getTime()
    );
    assert.equal((await getStudentAssignment(linaId, a.id, a.late))!.grade?.score, 7);

    // FR-056 with NFR-11: two approved corrections are too few for class statistics.
    const stats = await getClassOverview(irId, { assignmentId: a.id });
    assert.equal(stats.work, "assignment");
    assert.deepEqual(
      stats.weak.map((r) => [r.conceptName, r.students, r.percentWeak, r.percentLost]),
      [["Realism", 2, null, null]]
    );
    assert.equal(stats.questions.length, 2);
    assert.equal(stats.questions.every((q) => q.percentCorrect === null), true);
  });

  it("the database refuses a release on a grade that is not approved (NFR-17)", async () => {
    const a = await closed();
    await draftGrades(irId, a.id, {}, a.late);
    // Even a direct write cannot release a draft …
    await assert.rejects(
      db.grade.update({ where: { submissionId: a.lina }, data: { releasedAt: new Date() } })
    );
    await saveCorrection(
      irId,
      a.id,
      a.sara,
      leilaId,
      [
        { questionId: a.q1, points: "10", comment: "" },
        { questionId: a.q2, points: "5", comment: "" },
      ],
      { approve: true }
    );
    assert.equal((await releaseGrades(irId, a.id, leilaId)).ok, true);
    // … or turn a released grade back into a draft while it stays released.
    await assert.rejects(
      db.grade.update({ where: { submissionId: a.sara }, data: { status: "DRAFT" } })
    );
    const grades = await db.grade.findMany({
      where: { submission: { assignmentId: a.id } },
      orderBy: { submission: { student: { name: "asc" } } },
      select: { status: true, releasedAt: true },
    });
    assert.deepEqual(
      grades.map((g) => [g.status, g.releasedAt !== null]),
      [
        ["DRAFT", false],
        ["APPROVED", true],
      ]
    );
  });

  it("drafts 35 submissions of 2,000 words well inside the hour (NFR-05)", async () => {
    const course = await db.course.create({
      data: {
        code: `${TEST_COURSE_PREFIX} 5005`,
        title: "Batch correction test",
        term: "Fall 2026",
        instructors: { create: { userId: leilaId } },
        sections: { create: { name: "Section A" } },
      },
      include: { sections: true },
    });
    const section = course.sections[0];
    await db.user.createMany({
      data: Array.from({ length: 35 }, (_, i) => ({
        email: `batch-${i + 1}${TEST_EMAIL_DOMAIN}`,
        name: `Batch Student ${i + 1}`,
        role: "STUDENT" as const,
      })),
    });
    const students = await db.user.findMany({
      where: { email: { startsWith: "batch-", endsWith: TEST_EMAIL_DOMAIN } },
      select: { id: true },
    });
    assert.equal(students.length, 35);
    await db.enrollment.createMany({
      data: students.map((s) => ({ sectionId: section.id, userId: s.id })),
    });
    const dueAt = new Date(Date.now() - 60_000);
    const assignment = await db.assignment.create({
      data: {
        courseId: course.id,
        sectionId: section.id,
        title: `${MARK} Batch essay`,
        status: "PUBLISHED",
        publishedAt: new Date(Date.now() - DAY_MS),
        dueAt,
        rubricApprovedAt: new Date(Date.now() - DAY_MS),
        rubricApprovedById: leilaId,
        questions: {
          create: { position: 0, type: "WRITTEN", prompt: "Discuss cooperation between states.", maxPoints: 20 },
        },
        rubric: {
          create: [
            { position: 0, name: "Concept accuracy", description: "", weight: 60 },
            { position: 1, name: "Evidence from sources", description: "Use the readings.", weight: 30 },
            { position: 2, name: "Writing and clarity", description: "", weight: 10 },
          ],
        },
      },
      include: { questions: true },
    });
    // 2,000 words each, a little different per student.
    const sentence = "States cooperate when institutions make cheating visible because trust grows slowly. ";
    const essay = (n: number) => `${sentence.repeat(181)}Student ${n} cites Reading 4 on page ${n}.`;
    assert.equal(essay(1).trim().split(/\s+/).length >= 1990, true);
    for (const [index, student] of students.entries()) {
      await db.submission.create({
        data: {
          assignmentId: assignment.id,
          studentId: student.id,
          submittedAt: new Date(dueAt.getTime() - 3_600_000),
          answers: { create: { questionId: assignment.questions[0].id, text: essay(index + 1) } },
        },
      });
    }

    const started = Date.now();
    const result = await draftGrades(course.id, assignment.id);
    const elapsedMs = Date.now() - started;
    assert.equal(result.ok && result.drafted, 35);
    assert.equal(await db.grade.count({ where: { submission: { assignmentId: assignment.id } } }), 35);
    assert.equal(await db.gradeItem.count({ where: { grade: { submission: { assignmentId: assignment.id } } } }), 35);
    // NFR-05 allows 60 minutes; the simulated AI needs seconds. One minute is the test's ceiling.
    assert.equal(elapsedMs < 60_000, true, `drafting took ${elapsedMs} ms`);
    console.log(`    NFR-05: 35 draft corrections of 2,000-word answers in ${elapsedMs} ms`);
  });

  it("has the seeded corrections and counts them in the review queue", async () => {
    const problemSet = await db.assignment.findFirstOrThrow({ where: { title: "Problem Set 3" } });
    const view = (await getGradingView(leilaId, problemSet.id))!;
    assert.deepEqual(view.counts, { submitted: 7, uncorrected: 0, drafts: 2, approved: 5 });
    assert.equal(view.assignment.maxPoints, 20);
    assert.equal(view.blocked, null);
    // The first one opened is a draft waiting for review.
    assert.equal(view.selected!.status, "DRAFT");

    // Amine: the instructor's score differs from the AI's, and both are kept.
    const amine = view.submissions.find((s) => s.studentName === "Amine Tazi")!;
    assert.equal(amine.status, "APPROVED");
    assert.equal(amine.aiScore, 13.5);
    assert.equal(amine.finalScore, 12.5);
    const yasmine = view.submissions.find((s) => s.studentName === "Yasmine Alaoui")!;
    assert.deepEqual([yasmine.status, yasmine.aiScore, yasmine.finalScore], ["APPROVED", 20, 20]);
    // Omar never submitted, so he has no correction.
    assert.equal(view.submissions.some((s) => s.studentName === "Omar Chraibi"), false);

    const courses = await getInstructorCourses(leilaId);
    const overview = await gradingOverview(courses.map((c) => c.id));
    const row = overview.find((r) => r.id === problemSet.id)!;
    assert.deepEqual(
      [row.closed, row.rubricApproved, row.submitted, row.corrected, row.approved],
      [true, true, 7, 7, 5]
    );
    assert.equal(overview.find((r) => r.title === "Response Paper 2")?.closed, false);

    const drafts = await countDraftGrades(courses.map((c) => c.id));
    assert.equal(drafts >= 2, true);
    const queue = await getReviewQueue(courses);
    assert.equal(queue.items[0].href, "/instructor/grading");
    assert.match(queue.items[0].label, /draft corrections$/);
    const hassanCourseIds = (await getInstructorCourses(hassanId)).map((c) => c.id);

    // Amine's approved grade is released; Yasmine's and three more wait for their release.
    assert.deepEqual([amine.stage, yasmine.stage], ["RELEASED", "APPROVED"]);
    assert.deepEqual(view.release, { ready: 4, released: 1 });
    assert.equal(row.released, 1);
    const release = (await getReleaseView(leilaId, problemSet.id))!;
    assert.deepEqual(release.counts, {
      received: 7,
      drafted: 7,
      approved: 5,
      awaiting: 2,
      drafts: 2,
      undrafted: 0,
      ready: 4,
      released: 1,
    });
    assert.deepEqual(
      release.ready.map((r) => [r.studentName, r.finalScore]),
      [
        ["Imane Lahlou", 11],
        ["Karim Fassi", 17.5],
        ["Yasmine Alaoui", 20],
        ["Youssef El Amrani", 18],
      ]
    );
    // (This file's own test assignments in IR 1301 may add to the count while it runs.)
    assert.equal(await countGradesToRelease([problemSet.courseId]), 4);
    assert.equal((await countGradesToRelease(courses.map((c) => c.id))) >= 1, true);
    assert.equal(queue.items.some((item) => /approved grades? to release$/.test(item.label)), true);
    assert.equal(await countGradesToRelease(hassanCourseIds), 0);
    // Amine sees his released grade with the instructor's comment; Yasmine and Hamza see none.
    const amineId = (await demoUser("amine.tazi@schola.test")).id;
    const mine = (await getStudentAssignment(amineId, problemSet.id))!;
    assert.equal(mine.grade?.score, 12.5);
    assert.match(mine.questions[1].grade?.comment ?? "", /the calls never stop/);
    for (const email of ["yasmine.alaoui@schola.test", "hamza.bennani@schola.test"]) {
      const other = (await getStudentAssignment((await demoUser(email)).id, problemSet.id))!;
      assert.equal(other.grade, null, email);
      assert.equal(other.questions.every((q) => q.grade === null), true, email);
    }
    // Dr. Mernissi teaches ACC 2301 only: no draft corrections are his.
    const hassanCourses = await getInstructorCourses(hassanId);
    assert.equal(await countDraftGrades(hassanCourses.map((c) => c.id)), 0);
  });
});
