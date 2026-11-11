// Practice questions for every demo concept, produced by the simulated AI.
// Five per concept are already approved (so students can practise); the
// sixth stays "proposed" so the instructor's review queue has work in it.
import { CATALOG } from "../../src/lib/ai/catalog";
import { mockAi } from "../../src/lib/ai/mock";
import { db, NOW, sid } from "./db";
import { conceptId } from "./learning";
import { materialId } from "./materials";
import type { CourseCode, SeedPeople } from "./people";

/** Position of the question that is left for the instructor to review. */
const LEFT_FOR_REVIEW = 5;

export function questionId(code: string, concept: string, index: number): string {
  return sid("q", code, concept, String(index));
}

export async function seedQuestions(people: SeedPeople) {
  const reviewer = people.userId.get("leila.benali@schola.test")!;
  let created = 0;
  for (const course of CATALOG) {
    const courseId = people.courseId.get(course.code as CourseCode)!;
    for (const concept of course.concepts) {
      const sources = course.materials.flatMap((material) =>
        material.covers
          .filter((cover) => cover.concept === concept.name)
          .map((cover) => ({
            materialId: materialId(course.code, material.fileName),
            fileName: material.fileName,
            pageStart: cover.from,
            pageEnd: cover.to,
          }))
      );
      const proposals = await mockAi.generateQuestions({
        concept: { name: concept.name, description: concept.description },
        sources,
      });
      for (const [index, proposal] of proposals.entries()) {
        const id = questionId(course.code, concept.name, index);
        const content = {
          type: proposal.type,
          difficulty: proposal.difficulty,
          prompt: proposal.prompt,
          modelAnswer: proposal.modelAnswer,
          explanation: proposal.explanation,
          materialId: proposal.source?.materialId ?? null,
          sourcePage: proposal.source?.page ?? null,
        };
        const existing = await db.question.findUnique({ where: { id }, select: { id: true } });
        if (existing) {
          // Keep the instructor's review decision, options and hints as they are.
          await db.question.update({ where: { id }, data: { materialId: content.materialId } });
          continue;
        }
        const approved = index !== LEFT_FOR_REVIEW;
        await db.question.create({
          data: {
            id,
            courseId,
            conceptId: conceptId(course.code, concept.name),
            ...content,
            origin: "AI",
            status: approved ? "APPROVED" : "PROPOSED",
            reviewedById: approved ? reviewer : null,
            reviewedAt: approved ? NOW : null,
            options: {
              create: proposal.options.map((option, position) => ({ ...option, position })),
            },
            hints: {
              create: proposal.hints.map((text, position) => ({
                text,
                position,
                status: approved ? ("APPROVED" as const) : ("PROPOSED" as const),
              })),
            },
          },
        });
        created += 1;
      }
    }
  }
  return { created, total: await db.question.count() };
}
