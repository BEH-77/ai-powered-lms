import { getAi } from "@/lib/ai";
import { db } from "@/lib/db";
import { checkUpload, countPages } from "@/lib/materials";
import { storeFile } from "@/lib/storage";

// Uploading course materials and proposing concepts from them (FR-007–FR-009).
// Callers check that the instructor teaches the course first (NFR-08).

export async function getMaterials(courseId: string) {
  return db.material.findMany({
    where: { courseId },
    orderBy: [{ module: "asc" }, { fileName: "asc" }],
    select: {
      id: true,
      fileName: true,
      module: true,
      pageCount: true,
      sizeBytes: true,
      status: true,
      _count: { select: { sources: true } },
    },
  });
}

export async function getConceptsWithSources(courseId: string) {
  return db.concept.findMany({
    where: { courseId },
    orderBy: [{ status: "asc" }, { createdAt: "asc" }],
    select: {
      id: true,
      name: true,
      description: true,
      emphasized: true,
      status: true,
      sources: {
        orderBy: [{ material: { fileName: "asc" } }, { pageStart: "asc" }],
        select: {
          id: true,
          pageStart: true,
          pageEnd: true,
          material: { select: { id: true, fileName: true } },
        },
      },
    },
  });
}

export type UploadResult =
  | { ok: true; materialId: string; fileName: string; newConcepts: number; linkedConcepts: number }
  | { ok: false; error: string };

/**
 * Stores one uploaded file, then asks the AI which concepts it covers.
 * New concepts are saved as PROPOSED; concepts that already exist only get
 * a new source link. Nothing is visible to students until published.
 */
export async function addMaterial(
  course: { id: string; code: string },
  uploaderId: string,
  file: { name: string; bytes: Uint8Array },
  moduleLabel: string | null
): Promise<UploadResult> {
  const fileName = file.name.replace(/[\\/]/g, "_").slice(0, 160);
  const check = checkUpload(fileName, file.bytes.length, file.bytes.slice(0, 8));
  if (!check.ok) return check;

  const storagePath = await storeFile(course.id, check.extension, file.bytes);
  const pageCount = countPages(check.extension, file.bytes);
  const material = await db.material.create({
    data: {
      courseId: course.id,
      fileName,
      mimeType: check.mimeType,
      sizeBytes: file.bytes.length,
      storagePath,
      module: moduleLabel,
      pageCount,
      status: "PROCESSING",
      uploadedById: uploaderId,
    },
    select: { id: true },
  });

  try {
    const proposals = await getAi().proposeConcepts({
      courseCode: course.code,
      fileName,
      pageCount,
    });
    let newConcepts = 0;
    let linkedConcepts = 0;
    for (const proposal of proposals) {
      let concept = await db.concept.findUnique({
        where: { courseId_name: { courseId: course.id, name: proposal.name } },
        select: { id: true },
      });
      if (concept) linkedConcepts += 1;
      else {
        concept = await db.concept.create({
          data: {
            courseId: course.id,
            name: proposal.name,
            description: proposal.description,
            emphasized: proposal.emphasized,
            status: "PROPOSED",
          },
          select: { id: true },
        });
        newConcepts += 1;
      }
      await db.conceptSource.create({
        data: {
          conceptId: concept.id,
          materialId: material.id,
          pageStart: proposal.pageStart,
          pageEnd: proposal.pageEnd,
        },
      });
    }
    await db.material.update({ where: { id: material.id }, data: { status: "PROCESSED" } });
    return { ok: true, materialId: material.id, fileName, newConcepts, linkedConcepts };
  } catch (error) {
    console.error("Concept extraction failed", error);
    await db.material.update({ where: { id: material.id }, data: { status: "FAILED" } });
    return { ok: false, error: `${fileName} was uploaded, but its concepts could not be extracted.` };
  }
}

/** A material with its course, for the access check before serving the file. */
export async function getMaterialFile(materialId: string) {
  return db.material.findUnique({
    where: { id: materialId },
    select: { id: true, courseId: true, fileName: true, mimeType: true, storagePath: true },
  });
}
