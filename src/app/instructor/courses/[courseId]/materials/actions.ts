"use server";

import { redirect } from "next/navigation";
import { requireCourseInstructor } from "@/lib/authz";
import { db } from "@/lib/db";
import { field, withFlash } from "@/lib/flash";
import {
  addConcept,
  mergeConcept,
  publishConcepts,
  removeConcept,
  updateConcept,
  type ConceptResult,
} from "@/server/concepts";
import { addMaterial } from "@/server/materials";

const MAX_FILES = 10;

function pageOf(courseId: string) {
  return `/instructor/courses/${courseId}/materials`;
}

function finish(courseId: string, result: ConceptResult): never {
  redirect(
    withFlash(pageOf(courseId), result.ok ? { notice: result.message } : { error: result.error })
  );
}

/** FR-007, FR-008, FR-009: upload resources and get concept proposals. */
export async function uploadMaterialsAction(formData: FormData) {
  const courseId = field(formData, "courseId");
  const user = await requireCourseInstructor(courseId);
  const course = await db.course.findUniqueOrThrow({
    where: { id: courseId },
    select: { id: true, code: true },
  });
  const files = formData
    .getAll("files")
    .filter((f): f is File => f instanceof File && f.size > 0);
  if (files.length === 0) {
    redirect(withFlash(pageOf(courseId), { error: "Choose at least one PDF, PPTX or DOCX file." }));
  }
  if (files.length > MAX_FILES) {
    redirect(withFlash(pageOf(courseId), { error: `Upload at most ${MAX_FILES} files at a time.` }));
  }
  const moduleLabel = field(formData, "module").slice(0, 40) || null;

  const done: string[] = [];
  const failed: string[] = [];
  let proposed = 0;
  for (const file of files) {
    const result = await addMaterial(
      course,
      user.id,
      { name: file.name, bytes: new Uint8Array(await file.arrayBuffer()) },
      moduleLabel
    );
    if (result.ok) {
      done.push(result.fileName);
      proposed += result.newConcepts;
    } else failed.push(result.error);
  }
  redirect(
    withFlash(pageOf(courseId), {
      notice:
        done.length > 0
          ? `${done.length} file${done.length === 1 ? "" : "s"} processed, ${proposed} new concept${proposed === 1 ? "" : "s"} proposed for your review.`
          : undefined,
      error: failed.length > 0 ? failed.join(" ") : undefined,
    })
  );
}

/** FR-008: change the module / week of a resource. */
export async function setModuleAction(formData: FormData) {
  const courseId = field(formData, "courseId");
  await requireCourseInstructor(courseId);
  await db.material.updateMany({
    where: { id: field(formData, "materialId"), courseId },
    data: { module: field(formData, "module").slice(0, 40) || null },
  });
  redirect(withFlash(pageOf(courseId), { notice: "Module saved." }));
}

export async function addConceptAction(formData: FormData) {
  const courseId = field(formData, "courseId");
  await requireCourseInstructor(courseId);
  finish(
    courseId,
    await addConcept(courseId, {
      name: field(formData, "name"),
      description: field(formData, "description"),
    })
  );
}

/** One form, several buttons: save, remove or merge a concept (FR-010, FR-011). */
export async function conceptAction(formData: FormData) {
  const courseId = field(formData, "courseId");
  await requireCourseInstructor(courseId);
  const conceptId = field(formData, "conceptId");
  const intent = field(formData, "intent");
  if (intent === "remove") finish(courseId, await removeConcept(courseId, conceptId));
  if (intent === "merge") {
    finish(courseId, await mergeConcept(courseId, conceptId, field(formData, "mergeInto")));
  }
  finish(
    courseId,
    await updateConcept(courseId, conceptId, {
      name: field(formData, "name"),
      description: field(formData, "description"),
      emphasized: formData.get("emphasized") === "on",
    })
  );
}

export async function publishConceptsAction(formData: FormData) {
  const courseId = field(formData, "courseId");
  await requireCourseInstructor(courseId);
  finish(courseId, await publishConcepts(courseId));
}
