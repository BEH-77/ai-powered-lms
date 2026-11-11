import { catalogCourse } from "@/lib/ai/catalog";
import type { AiService, ProposedConcept } from "@/lib/ai/types";
import { displayTitle } from "@/lib/materials";

// Simulated AI (AI_MODE=mock). Deterministic: the same input always gives
// the same output, and nothing leaves the server.

function normalize(text: string): string {
  return text.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

/** Splits `pages` into `parts` consecutive ranges. */
function splitPages(pages: number, parts: number): [number, number][] {
  const size = Math.max(1, Math.floor(pages / parts));
  return Array.from({ length: parts }, (_, i) => {
    const start = Math.min(pages, i * size + 1);
    const end = i === parts - 1 ? pages : Math.min(pages, (i + 1) * size);
    return [start, Math.max(start, end)] as [number, number];
  });
}

export const mockAi: AiService = {
  async proposeConcepts({ courseCode, fileName, pageCount }) {
    const course = catalogCourse(courseCode);
    const title = displayTitle(fileName);
    const pages = pageCount ?? 1;
    const clamp = (page: number) => Math.max(1, Math.min(pages, page));

    if (course) {
      const describe = (name: string, from: number, to: number): ProposedConcept => {
        const known = course.concepts.find((c) => c.name === name)!;
        return {
          name,
          description: known.description,
          emphasized: false,
          pageStart: clamp(from),
          pageEnd: clamp(to),
        };
      };
      // A file the simulated model "recognizes": same name as a known resource.
      const known = course.materials.find((m) => normalize(m.fileName) === normalize(fileName));
      if (known) return known.covers.map((c) => describe(c.concept, c.from, c.to));

      // Otherwise: course concepts whose name appears in the file name.
      const wanted = normalize(title);
      const matches = course.concepts.filter((c) =>
        normalize(c.name)
          .split(" ")
          .some((word) => word.length > 3 && wanted.includes(word.replace(/s$/, "")))
      );
      if (matches.length > 0) {
        const ranges = splitPages(pages, matches.length);
        return matches.map((c, i) => describe(c.name, ranges[i][0], ranges[i][1]));
      }
    }

    // Unknown material: generic proposals for the instructor to rename.
    const topic = title.replace(/^(lecture|chapter|reading|week|lab sheet|slides?)\s*\d*\s*[-–:]*\s*/i, "") || title;
    const labels = ["core definitions", "worked examples", "common mistakes"];
    const ranges = splitPages(pages, labels.length);
    return labels.map((label, i) => ({
      name: `${topic}: ${label}`.slice(0, 80),
      description: `Proposed from "${title}". Rename or merge this concept before publishing.`,
      emphasized: false,
      pageStart: ranges[i][0],
      pageEnd: ranges[i][1],
    }));
  },
};
