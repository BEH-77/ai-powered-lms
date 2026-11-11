import assert from "node:assert/strict";
import { rm } from "node:fs/promises";
import path from "node:path";
import { after, before, describe, it } from "node:test";
import { db } from "@/lib/db";
import { buildPdf } from "@/lib/pdf";
import { readStored, uploadRoot } from "@/lib/storage";
import {
  addConcept,
  mergeConcept,
  publishConcepts,
  removeConcept,
  updateConcept,
} from "@/server/concepts";
import { createCourse } from "@/server/course-setup";
import { addMaterial, getConceptsWithSources, getMaterials } from "@/server/materials";
import { getStudentCourses } from "@/server/student-courses";
import { AMINE, LEILA, cleanUpTestData, demoCourse, demoUser, disconnect } from "./helpers";

describe("materials and concept mapping (FR-007–FR-011)", () => {
  let courseId = "";
  let leilaId = "";

  before(async () => {
    await cleanUpTestData();
    leilaId = (await demoUser(LEILA)).id;
    const created = await createCourse(leilaId, {
      code: "ZZT 2002",
      title: "Materials test course",
      term: "Fall 2026",
      sections: ["Section A"],
    });
    assert.equal(created.ok, true);
    if (created.ok) courseId = created.courseId;
  });

  after(async () => {
    await cleanUpTestData();
    if (courseId) await rm(path.join(uploadRoot(), courseId), { recursive: true, force: true });
    await disconnect();
  });

  it("stores an upload, counts its pages and proposes concepts with sources", async () => {
    const bytes = buildPdf([
      { text: "One" },
      { pageBreak: true },
      { text: "Two" },
      { pageBreak: true },
      { text: "Three" },
    ]);
    const result = await addMaterial(
      { id: courseId, code: "ZZT 2002" },
      leilaId,
      { name: "Lecture 01 - Testing basics.pdf", bytes },
      "Week 1"
    );
    assert.equal(result.ok, true);
    if (!result.ok) return;
    assert.equal(result.newConcepts, 3);

    const [material] = await getMaterials(courseId);
    assert.equal(material.status, "PROCESSED");
    assert.equal(material.pageCount, 3);
    assert.equal(material.module, "Week 1");
    const stored = await db.material.findUniqueOrThrow({ where: { id: material.id } });
    assert.equal((await readStored(stored.storagePath)).length, bytes.length);

    const concepts = await getConceptsWithSources(courseId);
    assert.equal(concepts.length, 3);
    for (const concept of concepts) {
      assert.equal(concept.status, "PROPOSED");
      assert.equal(concept.sources.length, 1);
      assert.equal(concept.sources[0].material.id, material.id);
    }
  });

  it("refuses a file that is not a PDF, PPTX or DOCX", async () => {
    const result = await addMaterial(
      { id: courseId, code: "ZZT 2002" },
      leilaId,
      { name: "notes.txt", bytes: new TextEncoder().encode("hello") },
      null
    );
    assert.equal(result.ok, false);
    assert.equal((await getMaterials(courseId)).length, 1);
  });

  it("lets the instructor add, edit, merge and remove proposed concepts", async () => {
    assert.equal((await addConcept(courseId, { name: "Unit tests", description: "" })).ok, true);
    assert.equal((await addConcept(courseId, { name: "unit tests", description: "" })).ok, false);

    let concepts = await getConceptsWithSources(courseId);
    const definitions = concepts.find((c) => c.name.endsWith("core definitions"))!;
    const examples = concepts.find((c) => c.name.endsWith("worked examples"))!;
    const mistakes = concepts.find((c) => c.name.endsWith("common mistakes"))!;

    const renamed = await updateConcept(courseId, definitions.id, {
      name: "Testing basics",
      description: "What a test is.",
      emphasized: true,
    });
    assert.equal(renamed.ok, true);

    assert.equal((await mergeConcept(courseId, examples.id, definitions.id)).ok, true);
    assert.equal((await removeConcept(courseId, mistakes.id)).ok, true);

    concepts = await getConceptsWithSources(courseId);
    assert.deepEqual(concepts.map((c) => c.name).sort(), ["Testing basics", "Unit tests"]);
    const merged = concepts.find((c) => c.name === "Testing basics")!;
    assert.equal(merged.emphasized, true);
    assert.equal(merged.sources.length, 2);
  });

  it("publishes proposed concepts, after which they cannot be removed", async () => {
    assert.equal((await publishConcepts(courseId)).ok, true);
    assert.equal((await publishConcepts(courseId)).ok, false);
    const concepts = await getConceptsWithSources(courseId);
    assert.equal(concepts.every((c) => c.status === "PUBLISHED"), true);
    assert.equal((await removeConcept(courseId, concepts[0].id)).ok, false);
  });

  it("does not let a concept be changed through another course", async () => {
    const other = await demoCourse("CSC 2302");
    const [concept] = await getConceptsWithSources(courseId);
    const result = await updateConcept(other.id, concept.id, {
      name: "Hijacked",
      description: "",
      emphasized: false,
    });
    assert.equal(result.ok, false);
  });
});

describe("students only see published concepts (FR-010)", () => {
  after(disconnect);

  it("hides proposed concepts and shows emphasis marks (FR-011)", async () => {
    const amine = await demoUser(AMINE);
    const course = await demoCourse("CSC 2302");
    const draft = await db.concept.create({
      data: { courseId: course.id, name: "ZZ test draft concept", status: "PROPOSED" },
    });
    try {
      const { courses } = await getStudentCourses(amine.id, new Date());
      const mine = courses.find((c) => c.courseId === course.id)!;
      assert.equal(mine.concepts.some((c) => c.id === draft.id), false);
      assert.equal(mine.concepts.find((c) => c.name === "Nested loops")?.emphasized, true);
      assert.equal(mine.concepts.find((c) => c.name === "Recursion")?.emphasized, false);
    } finally {
      await db.concept.delete({ where: { id: draft.id } });
    }
  });
});
