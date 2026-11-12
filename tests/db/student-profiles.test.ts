import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import { db } from "@/lib/db";
import { ratingFor } from "@/lib/rating";
import {
  assignPractice,
  assignableConcepts,
  assignedFor,
  listAssigned,
  withdrawAssigned,
} from "@/server/assigned-practice";
import { currentMastery } from "@/server/mastery";
import { endPractice, getPractice, startPractice, submitPracticeAnswer } from "@/server/practice";
import { getRoster, getStudentProfile } from "@/server/student-profiles";
import { AMINE, HASSAN, LEILA, SARA, demoCourse, demoUser, disconnect } from "./helpers";

const KARIM = "karim.fassi@schola.test"; // CSC 1401 Section A, CSC 2302
const OMAR = "omar.chraibi@schola.test"; // CSC 2302, ACC 2301
const HIBA = "hiba.zniber@schola.test"; // CSC 1401 Section B
/** Notes written by this test start with this marker and are deleted afterwards. */
const MARK = "ZZT";

describe("student profiles, assigned practice and hint history (FR-040, FR-041, FR-059)", () => {
  let leilaId = "";
  let amineId = "";
  let saraId = "";
  let karimId = "";
  let omarId = "";
  let hibaId = "";
  let dsaId = "";
  let dsaSectionA = "";
  let introId = "";
  let introSectionB = "";
  let accId = "";
  let irId = "";
  let recursionId = "";
  let startedAt = new Date();
  const sessionIds: string[] = [];

  before(async () => {
    startedAt = new Date();
    [leilaId, amineId, saraId, karimId, omarId, hibaId] = await Promise.all(
      [LEILA, AMINE, SARA, KARIM, OMAR, HIBA].map(async (email) => (await demoUser(email)).id)
    );
    const dsa = await demoCourse("CSC 2302");
    dsaId = dsa.id;
    dsaSectionA = dsa.sections[0].id;
    const intro = await demoCourse("CSC 1401");
    introId = intro.id;
    introSectionB = intro.sections.find((s) => s.name === "Section B")!.id;
    accId = (await demoCourse("ACC 2301")).id;
    irId = (await demoCourse("IR 1301")).id;
    recursionId = (
      await db.concept.findFirstOrThrow({ where: { courseId: dsaId, name: "Recursion" } })
    ).id;
    // Leftovers of an interrupted run.
    await db.assignedPractice.deleteMany({ where: { note: { startsWith: MARK } } });
    await db.practiceSession.deleteMany({
      where: {
        studentId: karimId,
        kind: "PRACTICE",
        endedAt: null,
        concepts: { some: { conceptId: recursionId } },
      },
    });
  });

  after(async () => {
    await db.assignedPractice.deleteMany({ where: { note: { startsWith: MARK } } });
    await db.practiceSession.deleteMany({ where: { id: { in: sessionIds } } });
    await db.masteryRecord.deleteMany({
      where: { studentId: karimId, source: "PRACTICE", recordedAt: { gte: startedAt } },
    });
    await disconnect();
  });

  it("lists the roster of a course with each student's weak concepts, most weak first", async () => {
    const roster = await getRoster(dsaId);
    assert.equal(roster.length, 8);
    assert.equal(roster.every((row) => row.sectionName === "Section A"), true);
    assert.equal(
      roster.every((row, i) => i === 0 || roster[i - 1].weak >= row.weak),
      true
    );
    const concepts = await db.concept.findMany({ where: { courseId: dsaId, status: "PUBLISHED" } });
    for (const row of roster) {
      const mastery = await currentMastery(
        row.id,
        concepts.map((c) => c.id)
      );
      const weak = [...mastery.values()].filter((value) => ratingFor(value) === "WEAK").length;
      assert.equal(row.weak, weak, row.name);
      assert.equal(row.rated, mastery.size, row.name);
    }
    assert.equal(roster.some((row) => row.id === amineId), true);
    // Students of other courses are not on it.
    assert.equal(roster.some((row) => row.id === saraId), false);
  });

  it("filters the roster by a section of the course only", async () => {
    const sectionB = await getRoster(introId, introSectionB);
    assert.deepEqual(sectionB.map((row) => row.name).sort(), [
      "Anas Tahiri",
      "Hiba Zniber",
      "Ilyas Cherkaoui",
    ]);
    assert.equal((await getRoster(introId)).length, 11);
    // A section of another course matches nobody.
    assert.deepEqual(await getRoster(dsaId, introSectionB), []);
  });

  it("shows one student's concept profile in the course, weakest first (FR-040)", async () => {
    const profile = (await getStudentProfile(dsaId, amineId))!;
    assert.equal(profile.student.name, "Amine Tazi");
    assert.equal(profile.section.name, "Section A");
    assert.equal(profile.concepts.length, 5);
    const mastery = await currentMastery(
      amineId,
      profile.concepts.map((c) => c.id)
    );
    for (const concept of profile.concepts) {
      assert.equal(concept.mastery, mastery.get(concept.id) ?? null, concept.name);
      assert.equal(concept.measuredAt instanceof Date, true);
    }
    assert.equal(
      profile.concepts.every((c, i, all) => i === 0 || all[i - 1].mastery! <= c.mastery!),
      true
    );
    const { weak, okay, strong, unrated } = profile.counts;
    assert.equal(weak + okay + strong + unrated, 5);
    assert.equal(weak >= 1, true);
    // Only concepts of this course.
    const names = profile.concepts.map((c) => c.name);
    assert.equal(names.includes("Nested loops"), true);
    assert.equal(names.includes("Revenue recognition"), false);
  });

  it("cannot open a student through a course they are not enrolled in (FR-040)", async () => {
    assert.equal(await getStudentProfile(irId, amineId), null);
    assert.equal(await getStudentProfile(dsaId, saraId), null);
    assert.equal(await getStudentProfile(dsaId, leilaId), null);
    assert.equal(await getStudentProfile("no-such-course", amineId), null);
  });

  it("shows the hints a student requested, attempt by attempt (FR-059)", async () => {
    const profile = (await getStudentProfile(dsaId, amineId))!;
    const seeded = profile.hints.find((a) => a.key === "seed-practice-amine-nested-loops-1")!;
    assert.deepEqual(seeded.conceptNames, ["Nested loops"]);
    assert.equal(seeded.hintCount, 2);
    assert.equal(seeded.questions.length, 2);
    for (const question of seeded.questions) {
      assert.notEqual(question.prompt, "");
      assert.equal(question.hints.length, 1);
      assert.equal(question.hints[0].number, 1);
      assert.notEqual(question.hints[0].text, "");
    }
    assert.equal(profile.hintCount >= 2, true);
    // Every hint shown is one the instructor approved.
    const texts = seeded.questions.flatMap((q) => q.hints.map((h) => h.text));
    const approved = await db.hint.count({ where: { text: { in: texts }, status: "APPROVED" } });
    assert.equal(approved >= texts.length, true);

    // Through another course of the same student, hints of this course do not appear.
    const accounting = (await getStudentProfile(accId, amineId))!;
    assert.deepEqual(accounting.hints, []);
    assert.equal(accounting.hintCount, 0);
  });

  it("shows the seeded practice and notes to the right students only (FR-041, NFR-07)", async () => {
    const amine = await assignedFor(amineId);
    const nested = amine.find((a) => a.conceptName === "Nested loops")!;
    assert.equal(nested.status, "DONE");
    assert.equal(nested.forSection, false);
    assert.equal(nested.assignedBy, "Dr. Leila Benali");
    assert.equal(nested.canPractise, true);
    const recursion = amine.find((a) => a.conceptName === "Recursion")!;
    assert.equal(recursion.forSection, true);
    assert.equal(recursion.status, "TODO");
    const note = amine.find((a) => a.conceptName === null)!;
    assert.equal(note.status, "NOTE");
    assert.equal(note.assignedBy, "Dr. Hassan Mernissi");
    assert.equal(note.courseTitle, "Principles of Accounting");
    // Newest first.
    assert.equal(amine.every((a, i) => i === 0 || amine[i - 1].createdAt >= a.createdAt), true);

    const sara = await assignedFor(saraId);
    const dilemma = sara.find((a) => a.conceptName === "Security dilemma")!;
    // Her demo session on the concept is unfinished (or was finished in the app).
    assert.equal(["STARTED", "DONE"].includes(dilemma.status), true);
    assert.equal(sara.some((a) => a.note.includes("revenue recognition")), false);
    assert.equal(sara.some((a) => a.conceptName === "Nested loops"), false);

    // The section-wide practice reaches the other students of the section too.
    const omar = await assignedFor(omarId);
    assert.equal(omar.some((a) => a.conceptName === "Recursion" && a.forSection), true);
    assert.equal(omar.some((a) => a.conceptName === "Nested loops"), false);
  });

  it("assigns practice with a note to one student and follows it to done (FR-041)", async () => {
    const result = await assignPractice(dsaId, leilaId, {
      target: { kind: "STUDENT", id: karimId },
      conceptId: recursionId,
      note: `  ${MARK} Check the base case first.  `,
    });
    assert.equal(result.ok, true);
    assert.match(result.ok ? result.message : "", /Practice on “Recursion” assigned to Karim Fassi/);

    const mine = async () =>
      (await assignedFor(karimId)).find((a) => a.note === `${MARK} Check the base case first.`)!;
    let item = await mine();
    assert.equal(item.status, "TODO");
    assert.equal(item.forSection, false);
    assert.equal(item.conceptId, recursionId);
    // Nobody else gets it.
    assert.equal((await assignedFor(omarId)).some((a) => a.note.startsWith(MARK)), false);
    assert.equal((await assignedFor(amineId)).some((a) => a.note.startsWith(MARK)), false);

    // The instructor sees it on the student's profile, with the same status.
    const listed = await listAssigned(dsaId, { id: karimId, sectionId: dsaSectionA });
    const seen = listed.find((a) => a.id === item.id)!;
    assert.equal(seen.status, "TODO");
    assert.equal(seen.recipient, "Karim Fassi");
    assert.equal(seen.forSection, false);
    // … together with what the whole section was given.
    assert.equal(listed.some((a) => a.forSection && a.conceptName === "Recursion"), true);

    const started = await startPractice(karimId, dsaId, recursionId);
    assert.equal(started.ok, true);
    if (!started.ok) return;
    sessionIds.push(started.sessionId);
    assert.equal((await mine()).status, "STARTED");

    // Ending the session without an answer is not practice.
    assert.equal((await endPractice(karimId, started.sessionId)).ok, true);
    assert.equal((await mine()).status, "TODO");

    const again = await startPractice(karimId, dsaId, recursionId);
    assert.equal(again.ok, true);
    if (!again.ok) return;
    sessionIds.push(again.sessionId);
    const question = (await getPractice(karimId, again.sessionId))!.question!;
    const options = await db.questionOption.findMany({ where: { questionId: question.id } });
    const answered = await submitPracticeAnswer(
      karimId,
      again.sessionId,
      question.type === "MCQ"
        ? { questionId: question.id, optionId: options.find((o) => o.isCorrect)!.id }
        : { questionId: question.id, answer: "Recursion is a function that calls itself on a smaller input until a base case." }
    );
    assert.equal(answered.ok, true);
    assert.equal((await mine()).status, "STARTED");
    assert.equal((await endPractice(karimId, again.sessionId)).ok, true);
    item = await mine();
    assert.equal(item.status, "DONE");
  });

  it("sends a feedback note to a whole section (FR-041)", async () => {
    const result = await assignPractice(introId, leilaId, {
      target: { kind: "SECTION", id: introSectionB },
      conceptId: null,
      note: `${MARK} Bring your laptops on Thursday.`,
    });
    assert.equal(result.ok, true);
    assert.match(result.ok ? result.message : "", /Feedback note sent to Section B \(3 students\)/);

    const hiba = (await assignedFor(hibaId)).find((a) => a.note.startsWith(MARK))!;
    assert.equal(hiba.status, "NOTE");
    assert.equal(hiba.forSection, true);
    assert.equal(hiba.conceptName, null);
    assert.equal(hiba.canPractise, false);
    // Section A students of the same course do not get it.
    assert.equal((await assignedFor(karimId)).some((a) => a.note.includes("laptops")), false);

    // Without a student, the instructor sees what whole sections were given.
    const sections = await listAssigned(introId);
    const listed = sections.find((a) => a.note.includes("laptops"))!;
    assert.equal(listed.recipient, "Section B");
    assert.equal(listed.status, null);
    assert.equal(sections.every((a) => a.forSection), true);
  });

  it("refuses assignments that are empty or reach outside the course (NFR-08)", async () => {
    const student = { kind: "STUDENT" as const, id: karimId };
    const cases: [string, Parameters<typeof assignPractice>[2], RegExp][] = [
      ["nothing given", { target: student, conceptId: null, note: "  " }, /Choose a concept/],
      ["nobody chosen", { target: null, conceptId: recursionId, note: "" }, /who this is for/],
      [
        "note too long",
        { target: student, conceptId: recursionId, note: `${MARK}${"x".repeat(1000)}` },
        /under 1000/,
      ],
      [
        "student of another course",
        { target: { kind: "STUDENT", id: saraId }, conceptId: recursionId, note: "" },
        /not enrolled in this course/,
      ],
      [
        "an instructor as the student",
        { target: { kind: "STUDENT", id: leilaId }, conceptId: recursionId, note: "" },
        /not enrolled in this course/,
      ],
      [
        "section of another course",
        { target: { kind: "SECTION", id: introSectionB }, conceptId: recursionId, note: "" },
        /not part of this course/,
      ],
    ];
    for (const [label, input, expected] of cases) {
      const result = await assignPractice(dsaId, leilaId, input);
      assert.equal(result.ok, false, label);
      assert.match(result.ok ? "" : result.error, expected, label);
    }
    // A concept of another course cannot be assigned through this one.
    const realism = await db.concept.findFirstOrThrow({ where: { courseId: irId, name: "Realism" } });
    const wrongConcept = await assignPractice(dsaId, leilaId, {
      target: student,
      conceptId: realism.id,
      note: "",
    });
    assert.match(wrongConcept.ok ? "" : wrongConcept.error, /published concept of this course/);
    assert.equal(await db.assignedPractice.count({ where: { note: { startsWith: `${MARK}x` } } }), 0);
  });

  it("offers the published concepts of the course with their approved questions", async () => {
    const concepts = await assignableConcepts(dsaId);
    assert.equal(concepts.length, 5);
    assert.equal(concepts.every((c) => c.questions === 5), true);
    assert.equal(concepts.some((c) => c.name === "Realism"), false);
  });

  it("withdraws an assignment only through its own course", async () => {
    const hassanId = (await demoUser(HASSAN)).id;
    const created = await assignPractice(accId, hassanId, {
      target: { kind: "STUDENT", id: omarId },
      conceptId: null,
      note: `${MARK} See me after class.`,
    });
    assert.equal(created.ok, true);
    const item = (await assignedFor(omarId)).find((a) => a.note.includes("See me after class"))!;
    assert.equal(item.assignedBy, "Dr. Hassan Mernissi");

    assert.equal((await withdrawAssigned(dsaId, item.id)).ok, false);
    assert.equal((await assignedFor(omarId)).some((a) => a.id === item.id), true);
    assert.equal((await withdrawAssigned(accId, item.id)).ok, true);
    assert.equal((await assignedFor(omarId)).some((a) => a.id === item.id), false);
    assert.equal((await withdrawAssigned(accId, item.id)).ok, false);
  });
});
