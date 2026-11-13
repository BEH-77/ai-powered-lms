// Rules for the resource coverage comparison (WF-17: FR-057, FR-058). Pure
// functions; the database work is in src/server/course-assistant.ts.
//
// An assignment covers concepts; course resources are mapped to concepts with
// a slide or page range (Phase 5). The comparison says, for every concept of
// an assignment, which resources cover it and what is missing.

export type CoverageSource = {
  materialId: string;
  fileName: string;
  pageStart: number;
  pageEnd: number;
  /** True when the resource is linked to the assignment (FR-044). */
  linked: boolean;
};

/**
 * What is missing for a concept, most serious first:
 * - UNCOVERED: no course resource is mapped to the concept (FR-057).
 * - NOT_LINKED: the course covers it, but no resource linked to the assignment does.
 * - NO_PRACTICE: it is explained, but the course has no applied material for it.
 */
export type GapKind = "UNCOVERED" | "NOT_LINKED" | "NO_PRACTICE";

export const GAP_ORDER: GapKind[] = ["UNCOVERED", "NOT_LINKED", "NO_PRACTICE"];

export const GAP_LABEL: Record<GapKind, string> = {
  UNCOVERED: "No course resource covers this concept",
  NOT_LINKED: "Covered in the course, but by no resource linked to this assignment",
  NO_PRACTICE: "Explained, but without applied material (exercise, lab or case study)",
};

/** Exercise sheets, lab sheets, case studies …: material students apply a concept with. */
export function isAppliedMaterial(fileName: string): boolean {
  return /exercise|\blab\b|case study|problem set|worksheet|tutorial|worked example|practice/i.test(
    fileName
  );
}

/** The gap for one concept, from the resources mapped to it; null when nothing is missing. */
export function gapOf(sources: CoverageSource[]): GapKind | null {
  if (sources.length === 0) return "UNCOVERED";
  if (!sources.some((source) => source.linked)) return "NOT_LINKED";
  if (!sources.some((source) => isAppliedMaterial(source.fileName))) return "NO_PRACTICE";
  return null;
}

export type CoverageRow<T> = T & { sources: CoverageSource[]; gap: GapKind | null };

/**
 * FR-057: every concept of an assignment with the resources that cover it.
 * Gaps come first (most serious first), then the covered concepts, by name.
 */
export function compareCoverage<T extends { id: string; name: string }>(
  concepts: T[],
  sources: (Omit<CoverageSource, "linked"> & { conceptId: string })[],
  linkedMaterialIds: string[]
): CoverageRow<T>[] {
  const linked = new Set(linkedMaterialIds);
  const rank = (gap: GapKind | null) => (gap ? GAP_ORDER.indexOf(gap) : GAP_ORDER.length);
  return concepts
    .map((concept) => {
      const own = sources
        .filter((source) => source.conceptId === concept.id)
        .map(({ materialId, fileName, pageStart, pageEnd }) => ({
          materialId,
          fileName,
          pageStart,
          pageEnd,
          linked: linked.has(materialId),
        }))
        // Linked resources first, then by file name and page.
        .sort(
          (a, b) =>
            Number(b.linked) - Number(a.linked) ||
            a.fileName.localeCompare(b.fileName) ||
            a.pageStart - b.pageStart
        );
      return { ...concept, sources: own, gap: gapOf(own) };
    })
    .sort((a, b) => rank(a.gap) - rank(b.gap) || a.name.localeCompare(b.name));
}

export type CoverageSummary = {
  concepts: number;
  /** Concepts with at least one course resource. */
  covered: number;
  /** FR-057: the names of the concepts no course resource covers. */
  uncovered: string[];
  /** Concepts with any gap, uncovered ones included. */
  gaps: number;
};

export function coverageSummary(rows: { name: string; gap: GapKind | null }[]): CoverageSummary {
  const uncovered = rows.filter((row) => row.gap === "UNCOVERED").map((row) => row.name);
  return {
    concepts: rows.length,
    covered: rows.length - uncovered.length,
    uncovered,
    gaps: rows.filter((row) => row.gap !== null).length,
  };
}

/** The course chat accepts one question of this length at most (FR-060). */
export const MAX_COURSE_QUESTION = 500;

/** What the instructor typed, or why it cannot be asked. */
export function cleanQuestion(text: string): { ok: true; text: string } | { ok: false; error: string } {
  const cleaned = text.replace(/\s+/g, " ").trim();
  if (cleaned === "") return { ok: false, error: "Type a question about this course first." };
  if (cleaned.length > MAX_COURSE_QUESTION) {
    return { ok: false, error: `Keep the question under ${MAX_COURSE_QUESTION} characters.` };
  }
  return { ok: true, text: cleaned };
}
