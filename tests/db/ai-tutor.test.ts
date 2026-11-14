import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import { MAX_PER_ASSIGNMENT, REFUSAL } from "@/lib/ai/tutor";
import { db } from "@/lib/db";
import {
  askTutor,
  assignmentTutorConversations,
  assignmentTutorOpen,
  setAssignmentTutor,
  tutorConversation,
} from "@/server/ai-tutor";
import { AMINE, HASSAN, LEILA, SARA, demoUser, disconnect } from "./helpers";

// "Ask AI" on the seeded "Response Paper 2" (IR 1301, open; Sara is enrolled,
// Amine is not; Leila teaches it, Hassan does not). Mock AI (tests never call Groq).
describe("Ask AI tutor: access, storage, limits", () => {
  let paper: { id: string; questionId: string };
  let saraId = "";
  let amineId = "";
  let leilaId = "";
  let hassanId = "";

  const clean = async () => {
    if (paper) await db.aiTutorMessage.deleteMany({ where: { assignmentId: paper.id } });
  };

  before(async () => {
    const found = await db.assignment.findFirstOrThrow({
      where: { title: "Response Paper 2", course: { code: "IR 1301" } },
      select: { id: true, questions: { orderBy: { position: "asc" }, select: { id: true }, take: 1 } },
    });
    paper = { id: found.id, questionId: found.questions[0].id };
    [saraId, amineId, leilaId, hassanId] = await Promise.all(
      [SARA, AMINE, LEILA, HASSAN].map(async (email) => (await demoUser(email)).id)
    );
    await clean();
  });
  after(async () => {
    await clean();
    await db.assignment.update({ where: { id: paper.id }, data: { aiTutorEnabled: false } });
    await disconnect();
  });

  const target = () => ({ kind: "assignment" as const, assignmentId: paper.id, questionId: paper.questionId });

  it("is off by default: nothing is sent or stored", async () => {
    await db.assignment.update({ where: { id: paper.id }, data: { aiTutorEnabled: false } });
    assert.equal(await assignmentTutorOpen(saraId, paper.id), false);
    const result = await askTutor(saraId, target(), "Which concept applies here?");
    assert.deepEqual(result, { ok: false, error: "Your instructor has not turned on Ask AI for this assignment." });
    assert.equal(await db.aiTutorMessage.count({ where: { assignmentId: paper.id } }), 0);
  });

  it("only an instructor of the course can turn it on (NFR-08)", async () => {
    assert.equal(await setAssignmentTutor(hassanId, paper.id, true), false);
    assert.equal(await setAssignmentTutor(leilaId, paper.id, true), true);
    assert.equal(await assignmentTutorOpen(saraId, paper.id), true);
  });

  it("answers an enrolled student and stores the question with the reply", async () => {
    const result = await askTutor(saraId, target(), "Which concept applies here?");
    assert.equal(result.ok, true);
    if (!result.ok) return;
    assert.deepEqual(
      result.messages.map((m) => m.role),
      ["STUDENT", "TUTOR"]
    );
    assert.equal(result.messages[0].content, "Which concept applies here?");
  });

  it("refuses to give the answer on graded work, and says so", async () => {
    const result = await askTutor(saraId, target(), "Just give me the answer");
    assert.equal(result.ok, true);
    if (!result.ok) return;
    assert.equal(result.refused, true);
    assert.equal(result.messages.at(-1)?.content, REFUSAL);
  });

  it("refuses a student who is not enrolled, an instructor, and a question of another assignment", async () => {
    assert.deepEqual(await askTutor(amineId, target(), "Hello?"), { ok: false, error: "Assignment not found." });
    assert.deepEqual(await askTutor(leilaId, target(), "Hello?"), { ok: false, error: "Assignment not found." });
    const other = await askTutor(saraId, { ...target(), questionId: "not-a-question" }, "Hello?");
    assert.deepEqual(other, { ok: false, error: "Choose one of this assignment's questions." });
  });

  it("closes at the deadline", async () => {
    const result = await askTutor(saraId, target(), "Hello?", new Date(Date.now() + 365 * 86_400_000));
    assert.deepEqual(result, { ok: false, error: "The deadline has passed. Ask AI is closed for this assignment." });
  });

  it("stops at the per-assignment limit", async () => {
    const used = await db.aiTutorMessage.count({ where: { assignmentId: paper.id, studentId: saraId, role: "STUDENT" } });
    const course = await db.assignment.findUniqueOrThrow({ where: { id: paper.id }, select: { courseId: true } });
    await db.aiTutorMessage.createMany({
      data: Array.from({ length: MAX_PER_ASSIGNMENT - used }, () => ({
        studentId: saraId,
        courseId: course.courseId,
        assignmentId: paper.id,
        role: "STUDENT" as const,
        content: "filler",
        // Yesterday, so the day limit is not what stops it.
        createdAt: new Date(Date.now() - 86_400_000),
      })),
    });
    const result = await askTutor(saraId, target(), "One more?");
    assert.equal(result.ok, false);
    if (result.ok) return;
    assert.match(result.error, /all 30 Ask AI messages for this assignment/);
  });

  it("instructors of the course read each student's conversation; others cannot", async () => {
    const forLeila = await assignmentTutorConversations(leilaId, paper.id);
    assert.ok(forLeila);
    const sara = forLeila.conversations.find((c) => c.student.id === saraId);
    assert.ok(sara);
    assert.equal(sara.messages.some((m) => m.content === "Which concept applies here?"), true);
    assert.equal(await assignmentTutorConversations(hassanId, paper.id), null);
    // A student only ever reads their own.
    assert.deepEqual(await tutorConversation(amineId, target()), []);
  });
});
