// Demo course materials: small PDFs generated here, one page per slide, so
// "open the source at slide N" really works (FR-025). Written to the upload
// folder under seed/ and overwritten on every run.
import { CATALOG, type CatalogCourse, type CatalogMaterial } from "../../src/lib/ai/catalog";
import { slug } from "../../src/lib/hash";
import { displayTitle, FILE_TYPES, locatorUnit } from "../../src/lib/materials";
import { buildPdf, type PdfBlock } from "../../src/lib/pdf";
import { storeFileAt } from "../../src/lib/storage";
import { db, sid } from "./db";
import { conceptId } from "./learning";
import type { CourseCode, SeedPeople } from "./people";

export function materialId(code: string, fileName: string): string {
  return sid("material", code, fileName);
}

function lecturePdf(course: CatalogCourse, material: CatalogMaterial, courseTitle: string) {
  const unit = locatorUnit(material.fileName) === "slide" ? "Slide" : "Page";
  const title = displayTitle(material.fileName);
  const blocks: PdfBlock[] = [];
  for (let page = 1; page <= material.pages; page++) {
    if (page > 1) blocks.push({ pageBreak: true });
    blocks.push({ text: `${courseTitle} · ${material.module}`, size: 10, muted: true });
    blocks.push({ text: `${title} — ${unit} ${page}`, size: 10, muted: true });
    const cover = material.covers.find((c) => page >= c.from && page <= c.to);
    if (!cover) {
      blocks.push({ text: page === 1 ? title : "Summary and reading", size: 22, bold: true, spaceBefore: 30 });
      blocks.push({
        text: `This resource covers: ${material.covers.map((c) => c.concept).join(", ")}.`,
        size: 13,
        spaceBefore: 16,
      });
      continue;
    }
    const concept = course.concepts.find((c) => c.name === cover.concept)!;
    const step = page - cover.from;
    blocks.push({ text: concept.name, size: 22, bold: true, spaceBefore: 30 });
    if (step === 0) {
      blocks.push({ text: "Definition", size: 13, bold: true, spaceBefore: 18 });
      blocks.push({ text: concept.description, size: 13, spaceBefore: 4 });
    } else if (page === cover.to) {
      blocks.push({ text: "Common mistake", size: 13, bold: true, spaceBefore: 18 });
      blocks.push({ text: concept.misconception + ".", size: 13, spaceBefore: 4 });
      blocks.push({ text: "Check yourself", size: 13, bold: true, spaceBefore: 18 });
      blocks.push({ text: concept.challenge.prompt, size: 13, spaceBefore: 4 });
    } else {
      blocks.push({ text: "Key idea", size: 13, bold: true, spaceBefore: 18 });
      blocks.push({
        text: `• ${concept.keyPoints[(step - 1) % concept.keyPoints.length]}`,
        size: 13,
        spaceBefore: 4,
        indent: 8,
      });
    }
  }
  return buildPdf(blocks, { footer: `${course.code} · demo material generated for Schola` });
}

export async function seedMaterials(people: SeedPeople) {
  const uploader = people.userId.get("leila.benali@schola.test")!;
  let files = 0;
  for (const course of CATALOG) {
    const courseId = people.courseId.get(course.code as CourseCode)!;
    const courseTitle = (await db.course.findUniqueOrThrow({ where: { id: courseId } })).title;
    for (const material of course.materials) {
      const bytes = lecturePdf(course, material, courseTitle);
      const storagePath = `seed/${slug(course.code)}/${slug(displayTitle(material.fileName))}.pdf`;
      await storeFileAt(storagePath, bytes);
      const id = materialId(course.code, material.fileName);
      const data = {
        fileName: material.fileName,
        mimeType: FILE_TYPES.pdf,
        sizeBytes: bytes.length,
        storagePath,
        module: material.module,
        pageCount: material.pages,
        status: "PROCESSED" as const,
      };
      await db.material.upsert({
        where: { id },
        update: data,
        create: { id, courseId, uploadedById: uploader, ...data },
      });
      for (const cover of material.covers) {
        const sourceId = sid("source", course.code, material.fileName, cover.concept);
        const source = {
          conceptId: conceptId(course.code, cover.concept),
          materialId: id,
          pageStart: cover.from,
          pageEnd: cover.to,
        };
        await db.conceptSource.upsert({
          where: { id: sourceId },
          update: source,
          create: { id: sourceId, ...source },
        });
      }
      files += 1;
    }
  }
  return { files };
}
