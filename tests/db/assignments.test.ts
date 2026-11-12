import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import { db } from "@/lib/db";
import {
  assignmentOptions,
  createAssignment,
  deleteDraft,
  getAssignmentAdmin,
  listAssignments,
  publishAssignment,
  saveAssignment,
  unpublishAssignment,
  type AssignmentInput,
} from "@/server/assignments";
import { HASSAN, LEILA, demoCourse, demoUser, disconnect } from "./helpers";

/** Assignments created by this test start with this marker and are deleted afterwards. */
const MARK = "ZZT";
const DAY_MS = 86_400_000;

describe("assignment creation and setup (FR-043, FR-044)", () => {
  let leilaId = "";
  let hassanId = "";
  let irId = "";
  let irSection = "";
  let introId = "";
  let introSectionB = "";
  let accId = "";
  let realismId = "";
  let institutionsId = "";
  let readingId = "";
  let lectureId = "";
  let otherConceptId = "";
  let otherMaterialId = "";

  const input = (over: Partial<AssignmentInput> = {}): AssignmentInput => ({
    title: `${MARK} Response Paper`,
    instructions: "Write 400 words.",
    dueAt: new Date(Date.now() + 7 * DAY_MS),
    sectionId: irSection,
    questions: [{ id: null, type: "WRITTEN", prompt: "Compare the two theories.", points: "20" }],
    materialIds: [readingId],
    conceptIds: [realismId],
    ...over,
  });

  async function draft(courseId = irId, title = `${MARK} Response Paper`) {
    const created = await createAssignment(courseId, leilaId, { title });
    assert.equal(created.ok, true);
    return created.ok ? created.assignmentId : "";
  }

  before(async () => {
    [leilaId, hassanId] = await Promise.all(
      [LEILA, HASSAN].map(async (email) => (await demoUser(email)).id)
    );
    const ir = await demoCourse("IR 1301");
    irId = ir.id;
    irSection = ir.sections[0].id;
    const intro = await demoCourse("CSC 1401");
    introId = intro.id;
    introSectionB = intro.sections.find((s) => s.name === "Section B")!.id;
    accId = (await demoCourse("ACC 2301")).id;
    const concept = (courseId: string, name: string) =>
      db.concept.findFirstOrThrow({ where: { courseId, name }, select: { id: true } });
    const material = (courseId: string, start: string) =>
      db.material.findFirstOrThrow({
        where: { courseId, fileName: { startsWith: start } },
        select: { id: true },
      });
    realismId = (await concept(irId, "Realism")).id;
    institutionsId = (await concept(irId, "Liberal institutionalism")).id;
    readingId = (await material(irId, "Reading 4")).id;
    lectureId = (await material(irId, "Lecture 6")).id;
    otherConceptId = (await concept(introId, "Arrays")).id;
    otherMaterialId = (await material(introId, "Lab sheet 4")).id;
    // Leftovers of an interrupted run.
    await db.assignment.deleteMany({ where: { title: { startsWith: MARK } } });
  });

  after(async () => {
    await db.assignment.deleteMany({ where: { title: { startsWith: MARK } } });
    await disconnect();
  });

  it("starts a draft in the course, for its first section", async () => {
    const id = await draft(introId, `${MARK} Lab`);
    const assignment = (await getAssignmentAdmin(leilaId, id))!;
    assert.equal(assignment.status, "DRAFT");
    assert.equal(assignment.course.id, introId);
    assert.equal(assignment.section.name, "Section A");
    assert.equal(assignment.dueAt, null);
    assert.deepEqual(assignment.questions, []);
    assert.deepEqual(
      assignment.course.sections.map((s) => [s.name, s.students]),
      [
        ["Section A", 8],
        ["Section B", 3],
      ]
    );
    const bad = await createAssignment(introId, leilaId, { title: " " });
    assert.equal(!bad.ok && /title/.test(bad.error), true);
  });

  it("saves the details, questions, resources and concepts of a draft (FR-043, FR-044)", async () => {
    const id = await draft();
    const dueAt = new Date(Date.now() + 5 * DAY_MS);
    const saved = await saveAssignment(
      irId,
      id,
      input({
        dueAt,
        questions: [
          { id: null, type: "WRITTEN", prompt: "  Compare the two theories.  ", points: "20" },
        ],
        materialIds: [readingId, lectureId, readingId],
        conceptIds: [realismId, institutionsId],
      })
    );
    assert.deepEqual(saved, { ok: true, message: "Draft saved." });

    let assignment = (await getAssignmentAdmin(leilaId, id))!;
    assert.equal(assignment.instructions, "Write 400 words.");
    assert.equal(assignment.dueAt?.getTime(), dueAt.getTime());
    assert.equal(assignment.questions.length, 1);
    assert.equal(assignment.questions[0].prompt, "Compare the two theories.");
    assert.equal(assignment.points, 20);
    assert.deepEqual([...assignment.materialIds].sort(), [readingId, lectureId].sort());
    assert.deepEqual([...assignment.conceptIds].sort(), [realismId, institutionsId].sort());

    // A second save: edit the first question, add one, drop a resource.
    const first = assignment.questions[0].id;
    await saveAssignment(
      irId,
      id,
      input({
        questions: [
          { id: first, type: "SHORT", prompt: "Define realism.", points: "5" },
          { id: null, type: "CODE", prompt: "A second question.", points: "2,5" },
          { id: null, type: "WRITTEN", prompt: "", points: "10" },
        ],
        materialIds: [lectureId],
        conceptIds: [realismId],
      })
    );
    assignment = (await getAssignmentAdmin(leilaId, id))!;
    assert.deepEqual(
      assignment.questions.map((q) => [q.type, q.prompt, q.maxPoints]),
      [
        ["SHORT", "Define realism.", 5],
        ["CODE", "A second question.", 2.5],
      ]
    );
    assert.equal(assignment.questions[0].id, first);
    assert.deepEqual(assignment.materialIds, [lectureId]);
    assert.deepEqual(assignment.conceptIds, [realismId]);

    // Removing the first question keeps the second and renumbers it.
    const second = assignment.questions[1].id;
    await saveAssignment(
      irId,
      id,
      input({
        questions: [
          { id: first, type: "SHORT", prompt: "Define realism.", points: "5", remove: true },
          { id: second, type: "CODE", prompt: "A second question.", points: "2.5" },
        ],
      })
    );
    const rows = await db.assignmentQuestion.findMany({ where: { assignmentId: id } });
    assert.deepEqual(
      rows.map((q) => [q.id, q.position]),
      [[second, 0]]
    );
  });

  it("keeps the concept a question tests and links it to the assignment (FR-056)", async () => {
    const id = await draft();
    const saved = await saveAssignment(
      irId,
      id,
      input({
        questions: [
          { id: null, type: "WRITTEN", prompt: "Explain institutions.", points: "10", conceptId: institutionsId },
        ],
        conceptIds: [realismId],
      })
    );
    assert.equal(saved.ok, true);
    let assignment = (await getAssignmentAdmin(leilaId, id))!;
    assert.deepEqual(
      assignment.questions.map((q) => [q.conceptId, q.conceptName]),
      [[institutionsId, "Liberal institutionalism"]]
    );
    // The tested concept is associated with the assignment even when it was not ticked.
    assert.deepEqual([...assignment.conceptIds].sort(), [realismId, institutionsId].sort());

    // "No concept" clears it again.
    const question = assignment.questions[0];
    await saveAssignment(
      irId,
      id,
      input({
        questions: [{ id: question.id, type: "WRITTEN", prompt: question.prompt, points: "10", conceptId: "" }],
      })
    );
    assignment = (await getAssignmentAdmin(leilaId, id))!;
    assert.deepEqual([assignment.questions[0].conceptId, assignment.questions[0].conceptName], [null, null]);

    // A concept of another course is refused, and nothing changes.
    const foreign = await saveAssignment(
      irId,
      id,
      input({
        questions: [{ id: question.id, type: "WRITTEN", prompt: "Changed", points: "10", conceptId: otherConceptId }],
      })
    );
    assert.equal(!foreign.ok && /concepts of this course/.test(foreign.error), true);
    assert.equal((await getAssignmentAdmin(leilaId, id))!.questions[0].prompt, "Explain institutions.");
  });

  it("only accepts a section, resources and concepts of its own course (NFR-08)", async () => {
    const id = await draft();
    const section = await saveAssignment(irId, id, input({ sectionId: introSectionB }));
    assert.equal(!section.ok && /section of this course/.test(section.error), true);
    const material = await saveAssignment(irId, id, input({ materialIds: [otherMaterialId] }));
    assert.equal(!material.ok && /resources of this course/.test(material.error), true);
    const concept = await saveAssignment(irId, id, input({ conceptIds: [otherConceptId] }));
    assert.equal(!concept.ok && /concepts of this course/.test(concept.error), true);
    // A question of another assignment cannot be edited through this one.
    const otherQuestion = await db.assignmentQuestion.findFirstOrThrow({
      where: { assignment: { title: "Problem Set 3" } },
    });
    const question = await saveAssignment(
      irId,
      id,
      input({ questions: [{ id: otherQuestion.id, type: "SHORT", prompt: "Hijack", points: "1" }] })
    );
    assert.deepEqual(question, { ok: false, error: "Question not found." });
    assert.equal(
      (await db.assignmentQuestion.findUniqueOrThrow({ where: { id: otherQuestion.id } })).prompt,
      otherQuestion.prompt
    );
    // Nothing was saved by the refused attempts.
    const assignment = (await getAssignmentAdmin(leilaId, id))!;
    assert.deepEqual(assignment.questions, []);
    assert.deepEqual(assignment.materialIds, []);
    // The assignment cannot be reached through another course either.
    const wrongCourse = await saveAssignment(introId, id, input());
    assert.deepEqual(wrongCourse, { ok: false, error: "Assignment not found." });
  });

  it("publishes only with a future deadline and a question, then locks the assignment", async () => {
    const id = await draft();
    const empty = await publishAssignment(irId, id);
    assert.equal(
      !empty.ok && /Set a submission deadline\. Add at least one question\./.test(empty.error),
      true
    );

    await saveAssignment(irId, id, input({ dueAt: new Date(Date.now() - DAY_MS) }));
    const past = await publishAssignment(irId, id);
    assert.equal(!past.ok && /must be in the future/.test(past.error), true);
    assert.equal((await getAssignmentAdmin(leilaId, id))!.status, "DRAFT");

    await saveAssignment(irId, id, input());
    const published = await publishAssignment(irId, id);
    assert.equal(published.ok && /is published for Section A/.test(published.message), true);
    const assignment = (await getAssignmentAdmin(leilaId, id))!;
    assert.equal(assignment.status, "PUBLISHED");
    assert.notEqual(assignment.publishedAt, null);

    const again = await publishAssignment(irId, id);
    assert.equal(!again.ok && /already published/.test(again.error), true);
    const locked = await saveAssignment(irId, id, input({ title: `${MARK} Changed` }));
    assert.equal(!locked.ok && /Return it to draft/.test(locked.error), true);
    const deleted = await deleteDraft(irId, id);
    assert.equal(!deleted.ok && /Only a draft/.test(deleted.error), true);

    // Back to draft: editable again, and no longer published.
    assert.equal((await unpublishAssignment(introId, id)).ok, false);
    assert.equal((await unpublishAssignment(irId, id)).ok, true);
    const draftAgain = (await getAssignmentAdmin(leilaId, id))!;
    assert.equal(draftAgain.status, "DRAFT");
    assert.equal(draftAgain.publishedAt, null);
    assert.equal((await unpublishAssignment(irId, id)).ok, false);
    assert.equal((await saveAssignment(irId, id, input({ title: `${MARK} Changed` }))).ok, true);
  });

  it("deletes a draft only through its own course", async () => {
    const id = await draft();
    await saveAssignment(irId, id, input());
    assert.equal((await deleteDraft(introId, id)).ok, false);
    assert.deepEqual(await deleteDraft(irId, id), { ok: true, message: "Draft deleted." });
    assert.equal(await getAssignmentAdmin(leilaId, id), null);
    assert.equal(await db.assignmentQuestion.count({ where: { assignmentId: id } }), 0);
  });

  it("shows an instructor only the assignments of courses they teach (NFR-08)", async () => {
    const id = await draft();
    assert.notEqual(await getAssignmentAdmin(leilaId, id), null);
    assert.equal(await getAssignmentAdmin(hassanId, id), null);

    const cafe = await db.assignment.findFirstOrThrow({ where: { title: "Café case study" } });
    assert.equal((await getAssignmentAdmin(hassanId, cafe.id))?.course.id, accId);

    const forHassan = await listAssignments([accId]);
    assert.deepEqual(
      forHassan.map((a) => a.title),
      ["Café case study"]
    );
  });

  it("lists drafts first, with their state, questions and points", async () => {
    const rows = (await listAssignments([irId, introId, accId])).filter(
      (a) => !a.title.startsWith(MARK)
    );
    assert.deepEqual(
      rows.map((a) => [a.title, a.courseCode, a.state, a.questionCount, a.points]),
      [
        ["Lab 4 report", "CSC 1401", "DRAFT", 1, 10],
        ["Café case study", "ACC 2301", "OPEN", 2, 20],
        ["Response Paper 2", "IR 1301", "OPEN", 1, 20],
      ]
    );
    const dsa = await demoCourse("CSC 2302");
    const closed = await listAssignments([dsa.id]);
    assert.deepEqual(
      closed.map((a) => [a.title, a.state, a.questionCount, a.points]),
      [["Problem Set 3", "CLOSED", 3, 20]]
    );
  });

  it("offers the processed resources and published concepts of the course (FR-044)", async () => {
    const options = await assignmentOptions(irId);
    assert.deepEqual(options.materials.map((m) => m.fileName).sort(), [
      "Lecture 6 - Institutions and cooperation.pdf",
      "Reading 4 - Realism.pdf",
    ]);
    assert.equal(options.concepts.length, 5);
    const reading = options.materials.find((m) => m.id === readingId)!;
    assert.equal(reading.covers.includes("Realism"), true);
    assert.equal(
      options.sources.some((s) => s.materialId === readingId && s.conceptId === realismId),
      true
    );
    // Nothing of another course.
    assert.equal(options.materials.some((m) => m.id === otherMaterialId), false);
    assert.equal(options.concepts.some((c) => c.id === otherConceptId), false);
  });

  it("has the seeded assignments associated with resources and concepts", async () => {
    const paper = await db.assignment.findFirstOrThrow({
      where: { title: "Response Paper 2", courseId: irId },
      select: {
        status: true,
        concepts: { select: { concept: { select: { name: true } } } },
        materials: { select: { material: { select: { fileName: true } } } },
      },
    });
    assert.equal(paper.status, "PUBLISHED");
    assert.deepEqual(paper.concepts.map((c) => c.concept.name).sort(), [
      "Liberal institutionalism",
      "Realism",
    ]);
    assert.equal(paper.materials.length, 2);
  });
});
