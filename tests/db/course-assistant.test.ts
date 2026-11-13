import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import { db } from "@/lib/db";
import { askCourse, clearCourseChat, courseFacts, getCourseAssistant } from "@/server/course-assistant";
import {
  HASSAN,
  LEILA,
  TEST_COURSE_PREFIX,
  cleanUpTestData,
  demoCourse,
  demoUser,
  disconnect,
} from "./helpers";

describe("course teaching assistant (FR-057, FR-058, FR-060 · NFR-08, NFR-11)", () => {
  let leilaId = "";
  let hassanId = "";
  let dsaId = "";
  let accId = "";
  /** Chat messages written by this test have a higher sequence number and are deleted afterwards. */
  let lastSeq = 0;

  const chatOf = (courseId: string, userId: string) =>
    db.courseChatMessage.findMany({ where: { courseId, userId }, orderBy: { seq: "asc" } });

  before(async () => {
    leilaId = (await demoUser(LEILA)).id;
    hassanId = (await demoUser(HASSAN)).id;
    dsaId = (await demoCourse("CSC 2302")).id;
    accId = (await demoCourse("ACC 2301")).id;
    await cleanUpTestData();
    lastSeq = (await db.courseChatMessage.aggregate({ _max: { seq: true } }))._max.seq ?? 0;
  });

  after(async () => {
    await db.courseChatMessage.deleteMany({ where: { seq: { gt: lastSeq } } });
    await cleanUpTestData();
    await disconnect();
  });

  it("compares the seeded assignment's concepts with the course resources (FR-057, FR-058)", async () => {
    const view = (await getCourseAssistant(leilaId, dsaId))!;
    assert.deepEqual(
      view.assignments.map((a) => [a.title, a.concepts, a.gaps]),
      [["Problem Set 3", 3, 1]]
    );
    const selected = view.selected!;
    assert.deepEqual(selected.summary, { concepts: 3, covered: 3, uncovered: [], gaps: 1 });
    // The gap comes first: Time complexity is only explained in the lecture.
    const [first, ...rest] = selected.rows;
    assert.deepEqual([first.conceptName, first.gap], ["Time complexity", "NO_PRACTICE"]);
    assert.deepEqual(
      first.sources.map((s) => [s.label, s.linked]),
      [["Lecture 07 - Algorithm analysis, slides 4–9", true]]
    );
    assert.match(first.sources[0].href, /^\/api\/materials\/.+#page=4$/);
    assert.match(first.suggestion!, /^Add an applied example on Time complexity next to Lecture 07/);
    assert.match(first.suggestion!, /keeps constants and lower-order terms in Big-O/);
    assert.equal(first.evidence, "3 of 8 students made a recurring error on it in practice.");
    assert.equal(rest.every((row) => row.gap === null && row.suggestion === null), true);
    assert.equal(view.chat.prompts[0], "Why are students missing Nested loops?");
  });

  it("finds uncovered and unlinked concepts (FR-057)", async () => {
    const course = await db.course.create({
      data: {
        code: `${TEST_COURSE_PREFIX} 7001`,
        title: "Coverage test",
        term: "Fall 2026",
        instructors: { create: { userId: leilaId } },
        sections: { create: { name: "Section A" } },
      },
      include: { sections: true },
    });
    const concept = (name: string) =>
      db.concept.create({ data: { courseId: course.id, name, description: `About ${name}.`, status: "PUBLISHED" } });
    const [stacks, queues, heaps] = await Promise.all([concept("Stacks"), concept("Queues"), concept("Heaps")]);
    const material = (fileName: string) =>
      db.material.create({
        data: {
          courseId: course.id,
          fileName,
          mimeType: "application/pdf",
          sizeBytes: 100,
          storagePath: `zz-test/${fileName}`,
          status: "PROCESSED",
        },
      });
    const [lecture, exercise] = await Promise.all([material("Lecture 3 - Stacks.pdf"), material("Exercise sheet 3.pdf")]);
    await db.conceptSource.createMany({
      data: [
        { conceptId: stacks.id, materialId: lecture.id, pageStart: 2, pageEnd: 4 },
        { conceptId: stacks.id, materialId: exercise.id, pageStart: 1, pageEnd: 1 },
        { conceptId: queues.id, materialId: exercise.id, pageStart: 2, pageEnd: 3 },
      ],
    });
    await db.assignment.create({
      data: {
        courseId: course.id,
        sectionId: course.sections[0].id,
        title: "Homework 1",
        materials: { create: { materialId: lecture.id } },
        concepts: { create: [stacks, queues, heaps].map((c) => ({ conceptId: c.id })) },
      },
    });

    const view = (await getCourseAssistant(leilaId, course.id))!;
    assert.deepEqual(view.assignments.map((a) => [a.title, a.status, a.gaps]), [["Homework 1", "DRAFT", 2]]);
    assert.deepEqual(view.selected!.summary, { concepts: 3, covered: 2, uncovered: ["Heaps"], gaps: 2 });
    assert.deepEqual(
      view.selected!.rows.map((r) => [r.conceptName, r.gap]),
      [
        ["Heaps", "UNCOVERED"],
        ["Queues", "NOT_LINKED"],
        ["Stacks", null],
      ]
    );
    const [heapsRow, queuesRow] = view.selected!.rows;
    assert.match(heapsRow.suggestion!, /^Add a short reading or a few slides that introduce Heaps: about Heaps\./);
    assert.equal(
      queuesRow.suggestion,
      "Link Exercise sheet 3, pages 2–3 to this assignment, or add a resource on Queues that students can open from it."
    );
    assert.deepEqual(queuesRow.sources.map((s) => s.linked), [false]);
    // No students: no evidence line and no statistics in the chat (NFR-11).
    assert.equal(heapsRow.evidence, null);
    const facts = await courseFacts(course.id);
    assert.deepEqual([facts.hidden, facts.work, facts.insights], [true, [], []]);
    assert.equal(facts.gaps.length, 2);
    // A resource whose extraction failed is not counted as coverage.
    await db.material.update({ where: { id: lecture.id }, data: { status: "FAILED" } });
    const failed = (await getCourseAssistant(leilaId, course.id))!;
    assert.deepEqual(
      failed.selected!.rows.find((r) => r.conceptName === "Stacks")!.gap,
      "NOT_LINKED"
    );
  });

  it("answers a question from the course's statistics and saves it with the answer (FR-060)", async () => {
    const before = await chatOf(dsaId, leilaId);
    assert.equal(before.length >= 4, true, "the seeded conversation");

    const asked = await askCourse(dsaId, leilaId, "  Which concepts are the weakest?  ");
    assert.deepEqual(asked, { ok: true, message: "Schola answered below." });
    const added = (await chatOf(dsaId, leilaId)).slice(before.length);
    assert.deepEqual(
      added.map((m) => [m.author, m.text.split("\n")[0].slice(0, 40)]),
      [
        ["INSTRUCTOR", "Which concepts are the weakest?"],
        ["SCHOLA", added[1].text.split("\n")[0].slice(0, 40)],
      ]
    );
    assert.match(added[1].headline!, /^Nested loops is the weakest concept: \d+ of 8 students are rated weak/);
    assert.equal(added[1].linkHref, `/instructor/insights?course=${dsaId}`);
    const nested = await db.concept.findFirstOrThrow({ where: { courseId: dsaId, name: "Nested loops" } });
    assert.equal(added[1].conceptId, nested.id);

    // A follow-up continues with the concept of the last answer.
    assert.equal((await askCourse(dsaId, leilaId, "What about earlier assignments?")).ok, true);
    const followUp = (await chatOf(dsaId, leilaId)).at(-1)!;
    assert.match(followUp.headline!, /Nested loops in Problem Set 3\.$/);
    assert.match(followUp.linkHref!, /assessment=assignment%3Aseed-assignment-dsa-problem-set-3$/);

    // The answer names no student of the course.
    assert.equal((await askCourse(dsaId, leilaId, "How is Amine Tazi doing?")).ok, true);
    const names = (
      await db.user.findMany({ where: { enrollments: { some: { section: { courseId: dsaId } } } }, select: { name: true } })
    ).map((u) => u.name ?? "");
    for (const message of (await chatOf(dsaId, leilaId)).filter((m) => m.author === "SCHOLA")) {
      assert.equal(names.some((name) => `${message.headline} ${message.text}`.includes(name)), false);
    }

    // An empty question is refused and nothing is saved.
    const count = (await chatOf(dsaId, leilaId)).length;
    assert.deepEqual(await askCourse(dsaId, leilaId, "   "), {
      ok: false,
      error: "Type a question about this course first.",
    });
    assert.equal((await chatOf(dsaId, leilaId)).length, count);
  });

  it("keeps each instructor's conversation to themselves and their own courses (NFR-08, NFR-11)", async () => {
    // Dr. Mernissi teaches ACC 2301 only.
    assert.equal(await getCourseAssistant(hassanId, dsaId), null);
    assert.deepEqual(await askCourse(dsaId, hassanId, "Which concepts are the weakest?"), {
      ok: false,
      error: "Course not found.",
    });
    assert.equal((await chatOf(dsaId, hassanId)).length, 0);

    // ACC 2301 has 4 students: its class statistics stay hidden in the chat.
    const view = (await getCourseAssistant(hassanId, accId))!;
    assert.equal(view.chat.prompts.some((p) => p.startsWith("Why are students missing")), false);
    assert.equal((await askCourse(accId, hassanId, "Which concepts are the weakest?")).ok, true);
    assert.equal((await chatOf(accId, hassanId)).at(-1)!.headline, "Class statistics are hidden for this course.");
    assert.equal((await askCourse(accId, hassanId, "Any gaps in the materials?")).ok, true);
    assert.match((await chatOf(accId, hassanId)).at(-1)!.text, /^Café case study · Adjusting entries: /);

    // Each instructor sees only their own conversation, and clears only their own.
    const leilaOnAcc = (await getCourseAssistant(leilaId, accId))!;
    assert.equal(leilaOnAcc.chat.messages.length, 0);
    assert.deepEqual(await clearCourseChat(accId, leilaId), { ok: false, error: "There is no conversation to clear." });
    assert.equal((await chatOf(accId, hassanId)).length, 4);
    assert.deepEqual(await clearCourseChat(accId, hassanId), { ok: true, message: "Conversation cleared." });
    assert.equal((await chatOf(accId, hassanId)).length, 0);
    assert.equal((await chatOf(dsaId, leilaId)).length >= 4, true);
  });
});
