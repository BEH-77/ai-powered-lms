import { db } from "@/lib/db";

// Instructor control over the concept list (FR-010, FR-011). Proposed
// concepts can be edited, merged, added or removed; publishing makes them
// visible to students. Every function is scoped to one course, and callers
// check that the instructor teaches it (NFR-08).

export type ConceptResult = { ok: true; message: string } | { ok: false; error: string };

const NAME_MAX = 80;

function cleanName(name: string): string | null {
  const cleaned = name.trim().replace(/\s+/g, " ");
  return cleaned.length >= 2 && cleaned.length <= NAME_MAX ? cleaned : null;
}

async function nameTaken(courseId: string, name: string, exceptId?: string) {
  const other = await db.concept.findFirst({
    where: { courseId, name: { equals: name, mode: "insensitive" }, NOT: exceptId ? { id: exceptId } : undefined },
    select: { id: true },
  });
  return other !== null;
}

export async function addConcept(
  courseId: string,
  input: { name: string; description: string }
): Promise<ConceptResult> {
  const name = cleanName(input.name);
  if (!name) return { ok: false, error: `Enter a concept name of 2 to ${NAME_MAX} characters.` };
  if (await nameTaken(courseId, name)) {
    return { ok: false, error: `This course already has a concept called "${name}".` };
  }
  await db.concept.create({
    data: { courseId, name, description: input.description.trim().slice(0, 500), status: "PROPOSED" },
  });
  return { ok: true, message: `"${name}" added as a proposed concept.` };
}

/** Rename, describe and mark as emphasized. Allowed for proposed and published concepts. */
export async function updateConcept(
  courseId: string,
  conceptId: string,
  input: { name: string; description: string; emphasized: boolean }
): Promise<ConceptResult> {
  const name = cleanName(input.name);
  if (!name) return { ok: false, error: `Enter a concept name of 2 to ${NAME_MAX} characters.` };
  if (await nameTaken(courseId, name, conceptId)) {
    return { ok: false, error: `This course already has a concept called "${name}".` };
  }
  const result = await db.concept.updateMany({
    where: { id: conceptId, courseId },
    data: { name, description: input.description.trim().slice(0, 500), emphasized: input.emphasized },
  });
  if (result.count === 0) return { ok: false, error: "Concept not found." };
  return { ok: true, message: `"${name}" saved.` };
}

/** Removes a concept that has not been published yet. */
export async function removeConcept(courseId: string, conceptId: string): Promise<ConceptResult> {
  const concept = await db.concept.findFirst({
    where: { id: conceptId, courseId },
    select: { name: true, status: true },
  });
  if (!concept) return { ok: false, error: "Concept not found." };
  if (concept.status !== "PROPOSED") {
    return { ok: false, error: "Published concepts cannot be removed: students already use them." };
  }
  await db.concept.delete({ where: { id: conceptId } });
  return { ok: true, message: `"${concept.name}" removed.` };
}

/**
 * Merges a proposed concept into another concept of the same course: its
 * source links move to the target, then it is deleted.
 */
export async function mergeConcept(
  courseId: string,
  fromId: string,
  intoId: string
): Promise<ConceptResult> {
  if (fromId === intoId) return { ok: false, error: "Choose a different concept to merge into." };
  const [from, into] = await Promise.all([
    db.concept.findFirst({
      where: { id: fromId, courseId },
      select: { name: true, status: true, sources: true },
    }),
    db.concept.findFirst({
      where: { id: intoId, courseId },
      select: { name: true, sources: true },
    }),
  ]);
  if (!from || !into) return { ok: false, error: "Concept not found." };
  if (from.status !== "PROPOSED") {
    return { ok: false, error: "Only proposed concepts can be merged into another concept." };
  }
  await db.$transaction(async (tx) => {
    for (const source of from.sources) {
      const duplicate = into.sources.some(
        (s) => s.materialId === source.materialId && s.pageStart === source.pageStart
      );
      if (!duplicate) {
        await tx.conceptSource.update({ where: { id: source.id }, data: { conceptId: intoId } });
      }
    }
    await tx.concept.delete({ where: { id: fromId } });
  });
  return { ok: true, message: `"${from.name}" merged into "${into.name}".` };
}

/** Publishes every proposed concept of the course to students. */
export async function publishConcepts(courseId: string): Promise<ConceptResult> {
  const result = await db.concept.updateMany({
    where: { courseId, status: "PROPOSED" },
    data: { status: "PUBLISHED" },
  });
  if (result.count === 0) return { ok: false, error: "There are no proposed concepts to publish." };
  return {
    ok: true,
    message: `${result.count} concept${result.count === 1 ? "" : "s"} published to students.`,
  };
}
