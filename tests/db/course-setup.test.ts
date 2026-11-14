import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import { db } from "@/lib/db";
import { parseRoster } from "@/lib/roster";
import { enrolledSections, enrollmentIn, teachesCourse } from "@/server/access";
import { createCourse, deleteCourse, importRoster, withStudentsMessage } from "@/server/course-setup";
import { readStored, storeFile } from "@/lib/storage";
import { getInstructorCourses } from "@/server/instructor-courses";
import {
  AMINE,
  HASSAN,
  LEILA,
  TEST_EMAIL_DOMAIN,
  cleanUpTestData,
  demoCourse,
  demoUser,
  disconnect,
} from "./helpers";

describe("course setup and roster import (FR-005, FR-006)", () => {
  before(cleanUpTestData);
  after(async () => {
    await cleanUpTestData();
    await disconnect();
  });

  it("creates a course with sections, owned by the instructor who made it", async () => {
    const leila = await demoUser(LEILA);
    const hassan = await demoUser(HASSAN);
    const created = await createCourse(leila.id, {
      code: "ZZT 1001",
      title: "Test course",
      term: "Fall 2026",
      sections: ["Section A", "Section B"],
    });
    assert.equal(created.ok, true);
    if (!created.ok) return;

    assert.equal(await teachesCourse(leila.id, created.courseId), true);
    assert.equal(await teachesCourse(hassan.id, created.courseId), false);
    const mine = await getInstructorCourses(leila.id);
    assert.deepEqual(
      mine.find((c) => c.id === created.courseId)?.sections.map((s) => s.name),
      ["Section A", "Section B"]
    );

    const again = await createCourse(leila.id, {
      code: "ZZT 1001",
      title: "Duplicate",
      term: "Fall 2026",
      sections: ["Section A"],
    });
    assert.equal(again.ok, false);
  });

  it("imports a roster: new accounts, existing students, sections and bad rows", async () => {
    const course = await db.course.findUniqueOrThrow({
      where: { code: "ZZT 1001" },
      include: { sections: true },
    });
    const sectionA = course.sections.find((s) => s.name === "Section A")!;
    const csv = [
      "email,name,section",
      `${AMINE},Amine Tazi,`,
      `new.one${TEST_EMAIL_DOMAIN},New One,B`,
      `new.two${TEST_EMAIL_DOMAIN},New Two,`,
      `${LEILA},Dr. Leila Benali,`,
      `ghost${TEST_EMAIL_DOMAIN},Ghost,Z`,
    ].join("\n");
    const parsed = parseRoster(csv);
    assert.deepEqual(parsed.problems, []);

    const result = await importRoster(course.id, sectionA.id, parsed.rows);
    assert.equal(result.enrolled, 3);
    assert.equal(result.createdAccounts, 2);
    assert.equal(result.problems.length, 2);
    assert.match(result.problems.join(" "), /instructor account/);
    assert.match(result.problems.join(" "), /no section "Z"/);

    const amine = await demoUser(AMINE);
    assert.equal((await enrollmentIn(amine.id, course.id))?.sectionName, "Section A");
    const newOne = await demoUser(`new.one${TEST_EMAIL_DOMAIN}`);
    assert.equal(newOne.role, "STUDENT");
    assert.equal((await enrollmentIn(newOne.id, course.id))?.sectionName, "Section B");

    // Importing the same file again changes nothing.
    const second = await importRoster(course.id, sectionA.id, parsed.rows);
    assert.equal(second.enrolled, 0);
    assert.equal(second.createdAccounts, 0);
    assert.equal(second.alreadyEnrolled, 3);
  });
});

describe("who can see which course (NFR-07, NFR-08)", () => {
  after(disconnect);

  it("a student is only enrolled in their own courses", async () => {
    const amine = await demoUser(AMINE);
    const codes = (await enrolledSections(amine.id)).map((s) => s.courseCode);
    assert.equal(codes.includes("CSC 2302"), true);
    assert.equal(codes.includes("IR 1301"), false);
    const ir = await demoCourse("IR 1301");
    assert.equal(await enrollmentIn(amine.id, ir.id), null);
  });

  it("an instructor only teaches their assigned courses", async () => {
    const hassan = await demoUser(HASSAN);
    const acc = await demoCourse("ACC 2301");
    const csc = await demoCourse("CSC 2302");
    assert.equal(await teachesCourse(hassan.id, acc.id), true);
    assert.equal(await teachesCourse(hassan.id, csc.id), false);
    assert.deepEqual(
      (await getInstructorCourses(hassan.id)).map((c) => c.code),
      ["ACC 2301"]
    );
  });
});

describe("deleting a course", () => {
  before(cleanUpTestData);
  after(async () => {
    await cleanUpTestData();
    await disconnect();
  });

  async function emptyCourse(code: string) {
    const leila = await demoUser(LEILA);
    const created = await createCourse(leila.id, { code, title: "Delete me", term: "Fall 2026", sections: ["Section A"] });
    assert.equal(created.ok, true);
    if (!created.ok) throw new Error("course not created");
    return { leila, courseId: created.courseId };
  }

  it("deletes the course with its contents and uploaded files once the code is typed", async () => {
    const { leila, courseId } = await emptyCourse("ZZT 4001");
    const section = await db.section.findFirstOrThrow({ where: { courseId } });
    await db.concept.create({ data: { courseId, name: "Test concept", description: "", status: "PUBLISHED" } });
    const storagePath = await storeFile(courseId, "pdf", new TextEncoder().encode("%PDF-1.4 test"));
    await db.material.create({
      data: { courseId, fileName: "test.pdf", mimeType: "application/pdf", sizeBytes: 13, storagePath, status: "PROCESSED" },
    });
    await db.assignment.create({ data: { courseId, sectionId: section.id, title: "Draft" } });

    const result = await deleteCourse(leila.id, courseId, " zzt 4001 ");
    assert.deepEqual(result, { ok: true, code: "ZZT 4001" });
    assert.equal(await db.course.count({ where: { id: courseId } }), 0);
    assert.equal(await db.section.count({ where: { courseId } }), 0);
    assert.equal(await db.concept.count({ where: { courseId } }), 0);
    assert.equal(await db.material.count({ where: { courseId } }), 0);
    assert.equal(await db.assignment.count({ where: { courseId } }), 0);
    await assert.rejects(readStored(storagePath), "the uploaded file is removed too");
  });

  it("refuses without the right code", async () => {
    const { leila, courseId } = await emptyCourse("ZZT 4002");
    const result = await deleteCourse(leila.id, courseId, "ZZT 4003");
    assert.equal(result.ok, false);
    assert.equal(await db.course.count({ where: { id: courseId } }), 1);
  });

  it("refuses a course with enrolled students, so their work is never lost", async () => {
    const { leila, courseId } = await emptyCourse("ZZT 4004");
    const section = await db.section.findFirstOrThrow({ where: { courseId } });
    const rows = parseRoster(`email,name\nstudent.del${TEST_EMAIL_DOMAIN},Del Student`).rows;
    await importRoster(courseId, section.id, rows);
    assert.equal(await db.enrollment.count({ where: { sectionId: section.id } }), 1);
    const result = await deleteCourse(leila.id, courseId, "ZZT 4004");
    assert.deepEqual(result, { ok: false, error: withStudentsMessage(1) });
    assert.equal(await db.course.count({ where: { id: courseId } }), 1);
  });

  it("refuses an instructor who does not teach the course (NFR-08)", async () => {
    const { courseId } = await emptyCourse("ZZT 4005");
    const hassan = await demoUser(HASSAN);
    const result = await deleteCourse(hassan.id, courseId, "ZZT 4005");
    assert.deepEqual(result, { ok: false, error: "Course not found." });
    assert.equal(await db.course.count({ where: { id: courseId } }), 1);
  });
});
