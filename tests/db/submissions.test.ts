import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import { db } from "@/lib/db";
import {
  createAssignment,
  getAssignmentAdmin,
  publishAssignment,
  saveAssignment,
  unpublishAssignment,
} from "@/server/assignments";
import { getStudentCourses } from "@/server/student-courses";
import { getStudentProfile } from "@/server/student-profiles";
import {
  askAssignmentHelp,
  getStudentAssignment,
  requestAssignmentHint,
  saveSubmission,
  studentAssignments,
} from "@/server/submissions";
import { AMINE, LEILA, SARA, demoCourse, demoUser, disconnect } from "./helpers";

const LINA = "lina.amrani@schola.test"; // CSC 1401, IR 1301
const OMAR = "omar.chraibi@schola.test"; // CSC 2302, ACC 2301
/** Assignments created by this test start with this marker and are deleted afterwards. */
const MARK = "ZZT";
const DAY_MS = 86_400_000;

describe("student assignments and submission (FR-048, FR-062, FR-022, FR-024)", () => {
  let leilaId = "";
  let saraId = "";
  let linaId = "";
  let amineId = "";
  let omarId = "";
  let irId = "";
  let irSection = "";
  let readingId = "";
  let realismId = "";

  /** A published assignment in IR 1301 with two questions; the first has two hints. */
  async function published(dueAt = new Date(Date.now() + 7 * DAY_MS), publish = true) {
    const created = await createAssignment(irId, leilaId, { title: `${MARK} Paper` });
    assert.equal(created.ok, true);
    const id = created.ok ? created.assignmentId : "";
    const saved = await saveAssignment(irId, id, {
      title: `${MARK} Paper`,
      instructions: "Write in your own words.",
      dueAt,
      sectionId: irSection,
      questions: [
        {
          id: null,
          type: "WRITTEN",
          prompt: "Compare the two theories.",
          points: "15",
          hints: "Start with one sentence per theory.\nThen choose an example.",
        },
        { id: null, type: "SHORT", prompt: "Define the security dilemma.", points: "5" },
      ],
      materialIds: [readingId],
      conceptIds: [realismId],
    });
    assert.equal(saved.ok, true);
    if (publish) assert.equal((await publishAssignment(irId, id)).ok, true);
    const questions = await db.assignmentQuestion.findMany({
      where: { assignmentId: id },
      orderBy: { position: "asc" },
    });
    return { id, dueAt, q1: questions[0].id, q2: questions[1].id };
  }

  before(async () => {
    [leilaId, saraId, linaId, amineId, omarId] = await Promise.all(
      [LEILA, SARA, LINA, AMINE, OMAR].map(async (email) => (await demoUser(email)).id)
    );
    const ir = await demoCourse("IR 1301");
    irId = ir.id;
    irSection = ir.sections[0].id;
    readingId = (
      await db.material.findFirstOrThrow({
        where: { courseId: irId, fileName: { startsWith: "Reading 4" } },
      })
    ).id;
    realismId = (
      await db.concept.findFirstOrThrow({ where: { courseId: irId, name: "Realism" } })
    ).id;
    // Leftovers of an interrupted run.
    await db.assignment.deleteMany({ where: { title: { startsWith: MARK } } });
  });

  after(async () => {
    await db.assignment.deleteMany({ where: { title: { startsWith: MARK } } });
    await disconnect();
  });

  it("shows a student the instructions, due date and resources before submitting (FR-062)", async () => {
    const { id, dueAt, q1, q2 } = await published();
    const view = (await getStudentAssignment(saraId, id))!;
    assert.equal(view.title, `${MARK} Paper`);
    assert.equal(view.instructions, "Write in your own words.");
    assert.equal(view.dueAt.getTime(), dueAt.getTime());
    assert.equal(view.open, true);
    assert.equal(view.state, "ACTIVE");
    assert.equal(view.courseCode, "IR 1301");
    assert.deepEqual(view.materials, [{ id: readingId, fileName: "Reading 4 - Realism.pdf" }]);
    assert.deepEqual(view.concepts, ["Realism"]);
    assert.equal(view.points, 20);
    assert.deepEqual(
      view.questions.map((q) => [q.id, q.type, q.prompt, q.answer, q.hints, q.hintsLeft]),
      [
        [q1, "WRITTEN", "Compare the two theories.", "", [], 2],
        [q2, "SHORT", "Define the security dilemma.", "", [], 0],
      ]
    );
    assert.equal(view.submittedAt, null);
    assert.equal(view.savedAt, null);
  });

  it("only shows published assignments of the student's own sections (NFR-07)", async () => {
    const open = await published();
    const draft = await published(undefined, false);
    // Sara takes IR 1301; Amine does not.
    assert.equal((await studentAssignments(saraId)).some((a) => a.id === open.id), true);
    assert.equal((await studentAssignments(saraId)).some((a) => a.id === draft.id), false);
    assert.equal(await getStudentAssignment(saraId, draft.id), null);
    assert.equal((await studentAssignments(amineId)).some((a) => a.id === open.id), false);
    assert.equal(await getStudentAssignment(amineId, open.id), null);
    const outsider = await saveSubmission(
      amineId,
      open.id,
      [{ questionId: open.q1, text: "Not my course." }],
      { submit: true }
    );
    assert.deepEqual(outsider, { ok: false, error: "Assignment not found." });
    assert.deepEqual(await requestAssignmentHint(amineId, open.id, open.q1), {
      ok: false,
      error: "Assignment not found.",
    });
    assert.equal(await db.submission.count({ where: { assignmentId: open.id } }), 0);
  });

  it("saves a draft, submits it and lets the student change it until the deadline (FR-048)", async () => {
    const { id, q1, q2 } = await published();
    const nothing = await saveSubmission(saraId, id, [{ questionId: q1, text: "  " }], { submit: true });
    assert.equal(!nothing.ok && /Write your answer/.test(nothing.error), true);

    const draft = await saveSubmission(
      saraId,
      id,
      [
        { questionId: q1, text: "  My first thoughts.  " },
        { questionId: q2, text: "" },
      ],
      { submit: false }
    );
    assert.equal(draft.ok && /not submitted yet/.test(draft.message), true);
    let view = (await getStudentAssignment(saraId, id))!;
    assert.equal(view.state, "ACTIVE");
    assert.equal(view.submittedAt, null);
    assert.notEqual(view.savedAt, null);
    assert.deepEqual(view.questions.map((q) => q.answer), ["My first thoughts.", ""]);
    assert.equal((await studentAssignments(saraId)).find((a) => a.id === id)?.hasDraft, true);

    const submitted = await saveSubmission(
      saraId,
      id,
      [
        { questionId: q1, text: "My finished answer." },
        { questionId: q2, text: "A spiral of mistrust." },
      ],
      { submit: true }
    );
    assert.equal(submitted.ok && /is submitted/.test(submitted.message), true);
    view = (await getStudentAssignment(saraId, id))!;
    assert.equal(view.state, "SUBMITTED");
    assert.notEqual(view.submittedAt, null);
    assert.deepEqual(view.questions.map((q) => q.answer), [
      "My finished answer.",
      "A spiral of mistrust.",
    ]);

    // A later save before the deadline replaces the answer; the work stays submitted.
    await saveSubmission(saraId, id, [{ questionId: q2, text: "A better definition." }], { submit: false });
    view = (await getStudentAssignment(saraId, id))!;
    assert.equal(view.state, "SUBMITTED");
    assert.deepEqual(view.questions.map((q) => q.answer), [
      "My finished answer.",
      "A better definition.",
    ]);
    // One submission per student and assignment.
    assert.equal(await db.submission.count({ where: { assignmentId: id, studentId: saraId } }), 1);

    // Another student of the section sees the assignment, never Sara's answers.
    const lina = (await getStudentAssignment(linaId, id))!;
    assert.deepEqual(lina.questions.map((q) => q.answer), ["", ""]);
    assert.equal(lina.state, "ACTIVE");

    // The instructor sees how many handed it in.
    const admin = (await getAssignmentAdmin(leilaId, id))!;
    assert.equal(admin.submitted, 1);
    assert.equal(admin.drafts, 0);
  });

  it("accepts nothing after the deadline (FR-048)", async () => {
    const { id, dueAt, q1 } = await published();
    await saveSubmission(saraId, id, [{ questionId: q1, text: "On time." }], { submit: true });
    const late = new Date(dueAt.getTime() + 1000);

    const closed = { ok: false, error: "The deadline has passed. This assignment no longer accepts answers." };
    assert.deepEqual(
      await saveSubmission(saraId, id, [{ questionId: q1, text: "Too late." }], { submit: true }, late),
      closed
    );
    assert.deepEqual(
      await saveSubmission(linaId, id, [{ questionId: q1, text: "Too late." }], { submit: false }, late),
      closed
    );
    // Exactly at the deadline is already too late.
    assert.deepEqual(
      await saveSubmission(linaId, id, [{ questionId: q1, text: "Too late." }], { submit: true }, dueAt),
      closed
    );
    const sara = (await getStudentAssignment(saraId, id, late))!;
    assert.equal(sara.open, false);
    assert.equal(sara.state, "CLOSED");
    assert.equal(sara.questions[0].answer, "On time.");
    const lina = (await getStudentAssignment(linaId, id, late))!;
    assert.equal(lina.state, "MISSED");
    assert.equal(await db.submission.count({ where: { assignmentId: id, studentId: linaId } }), 0);

    const hint = await requestAssignmentHint(saraId, id, q1, late);
    assert.equal(!hint.ok && /only available while the assignment is open/.test(hint.error), true);
    const help = await askAssignmentHelp(saraId, id, "Where do I start?", late);
    assert.deepEqual(help, { ok: false, error: "This assignment is closed." });
  });

  it("refuses an answer to a question of another assignment", async () => {
    const one = await published();
    const other = await published();
    const result = await saveSubmission(
      saraId,
      one.id,
      [{ questionId: other.q1, text: "Wrong place." }],
      { submit: true }
    );
    assert.equal(!result.ok && /not part of this assignment/.test(result.error), true);
    assert.equal(await db.submission.count({ where: { assignmentId: { in: [one.id, other.id] } } }), 0);
  });

  it("gives only instructor-approved hints, one at a time, and records them (FR-022, FR-059)", async () => {
    const { id, q1, q2 } = await published();
    // A hint that is not approved is never given.
    await db.hint.create({
      data: { assignmentQuestionId: q1, position: 5, text: "Unapproved hint.", status: "PROPOSED" },
    });

    const first = await requestAssignmentHint(saraId, id, q1);
    assert.equal(first.ok && first.hint, "Start with one sentence per theory.");
    const second = await requestAssignmentHint(saraId, id, q1);
    assert.equal(second.ok && second.hint, "Then choose an example.");
    const third = await requestAssignmentHint(saraId, id, q1);
    assert.equal(!third.ok && /seen every hint/.test(third.error), true);
    const none = await requestAssignmentHint(saraId, id, q2);
    assert.equal(!none.ok && /has not approved a hint/.test(none.error), true);

    const view = (await getStudentAssignment(saraId, id))!;
    assert.deepEqual(view.questions[0].hints, [
      "Start with one sentence per theory.",
      "Then choose an example.",
    ]);
    assert.equal(view.questions[0].hintsLeft, 0);
    // Asking for a hint does not create a submission.
    assert.equal(await db.submission.count({ where: { assignmentId: id } }), 0);
    // Another student has not seen any hint.
    const lina = (await getStudentAssignment(linaId, id))!;
    assert.deepEqual(lina.questions[0].hints, []);
    assert.equal(lina.questions[0].hintsLeft, 2);

    // The instructor sees the request in the student's hint history.
    const profile = (await getStudentProfile(irId, saraId))!;
    const attempt = profile.hints.find((a) => a.assignmentTitle === `${MARK} Paper`)!;
    assert.equal(attempt.hintCount, 2);
    assert.equal(attempt.questions[0].prompt, "Compare the two theories.");
    assert.deepEqual(
      attempt.questions[0].hints.map((h) => [h.number, h.text]),
      [
        [1, "Start with one sentence per theory."],
        [2, "Then choose an example."],
      ]
    );
  });

  it("refuses to write graded work and offers guidance instead (FR-024)", async () => {
    const { id } = await published();
    const refused = await askAssignmentHelp(saraId, id, "Write the essay for me");
    assert.equal(refused.ok && refused.refused, true);
    assert.equal(refused.ok && /can't write or solve graded work/.test(refused.text), true);
    assert.equal(refused.ok && /Reading 4 - Realism/.test(refused.text), true);
    const guided = await askAssignmentHelp(saraId, id, "Which definition applies?");
    assert.equal(guided.ok && guided.refused, false);
    assert.equal(guided.ok && /realism/.test(guided.text), true);
    const empty = await askAssignmentHelp(saraId, id, "  ");
    assert.deepEqual(empty, { ok: false, error: "Type a question first." });
    assert.deepEqual(await askAssignmentHelp(amineId, id, "Where do I start?"), {
      ok: false,
      error: "Assignment not found.",
    });
  });

  it("keeps an assignment published once a student has started it", async () => {
    const { id, q1 } = await published();
    await saveSubmission(saraId, id, [{ questionId: q1, text: "A draft." }], { submit: false });
    const result = await unpublishAssignment(irId, id);
    assert.equal(!result.ok && /1 student has already started or submitted/.test(result.error), true);
    assert.equal((await getAssignmentAdmin(leilaId, id))!.status, "PUBLISHED");
    const admin = (await getAssignmentAdmin(leilaId, id))!;
    assert.equal(admin.submitted, 0);
    assert.equal(admin.drafts, 1);
  });

  it("lists an open assignment under coming up until it is submitted", async () => {
    const { id, q1 } = await published(new Date(Date.now() + 3 * DAY_MS));
    const now = new Date();
    let { upcoming, courses } = await getStudentCourses(saraId, now);
    const item = upcoming.find((u) => u.id === id)!;
    assert.equal(item.kind, "ASSIGNMENT");
    assert.equal(item.href, `/student/assignments?open=${id}`);
    assert.deepEqual(item.conceptIds, [realismId]);
    assert.equal(
      upcoming.every((u, i) => i === 0 || upcoming[i - 1].at.getTime() <= u.at.getTime()),
      true
    );
    // FR-003: the course's "next" stays its next assessment, never an assignment.
    assert.equal(courses.every((c) => c.next === null || c.next.kind === "ASSESSMENT"), true);

    await saveSubmission(saraId, id, [{ questionId: q1, text: "Done." }], { submit: true });
    ({ upcoming, courses } = await getStudentCourses(saraId, now));
    assert.equal(upcoming.some((u) => u.id === id), false);
    // Not on the list of a student of another course.
    assert.equal((await getStudentCourses(amineId, now)).upcoming.some((u) => u.id === id), false);
  });

  it("has the seeded submissions", async () => {
    const amine = await studentAssignments(amineId);
    assert.deepEqual(
      amine.map((a) => [a.title, a.state]),
      [
        ["Café case study", "ACTIVE"],
        // Amine's grade for Problem Set 3 is released in the demo data (Phase 18).
        ["Problem Set 3", "GRADED"],
      ]
    );
    const problemSet = amine.find((a) => a.title === "Problem Set 3")!;
    const view = (await getStudentAssignment(amineId, problemSet.id))!;
    assert.equal(view.open, false);
    assert.match(view.questions[0].answer, /^O\(2n\)/);

    // Omar saved a draft and never submitted it.
    const omar = (await studentAssignments(omarId)).find((a) => a.title === "Problem Set 3")!;
    assert.equal(omar.state, "MISSED");
    assert.equal(omar.hasDraft, true);

    const admin = (await getAssignmentAdmin(leilaId, problemSet.id))!;
    assert.equal(admin.submitted, 7);
    assert.equal(admin.drafts, 1);
    assert.deepEqual(admin.questions[2].hints.length, 2);

    const sara = await studentAssignments(saraId);
    const paper = sara.find((a) => a.title === "Response Paper 2")!;
    assert.equal(paper.state, "ACTIVE");
    assert.equal(paper.hasDraft, true);
    assert.equal((await studentAssignments(linaId)).find((a) => a.title === "Response Paper 2")?.state, "SUBMITTED");
  });
});
