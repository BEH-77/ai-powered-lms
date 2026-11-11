import { parseCsv } from "@/lib/csv";
import { EMAIL_PATTERN } from "@/lib/roster";

// FR-019: reading assessment question scores from a CSV file, and FR-020:
// turning a student's question scores into a per-concept breakdown.
//
// Expected file: first row "email, Q1, Q2, ..."; one row per student with
// the points earned on each question. An optional row whose first cell is
// "max" gives the maximum points of each question.

export type ScoreRow = { line: number; email: string; points: (number | null)[] };

export type ScoresParse = {
  labels: string[];
  /** Maximum points per question, when the file has a "max" row. */
  max: (number | null)[] | null;
  rows: ScoreRow[];
  problems: string[];
};

export const MAX_QUESTIONS = 60;

function toNumber(cell: string | undefined): number | null {
  if (cell === undefined || cell.trim() === "") return null;
  const value = Number(cell.replace(",", "."));
  return Number.isFinite(value) && value >= 0 ? value : null;
}

export function parseScores(text: string): ScoresParse {
  const empty: ScoresParse = { labels: [], max: null, rows: [], problems: [] };
  const table = parseCsv(text);
  if (table.length === 0) return { ...empty, problems: ["The file is empty."] };

  const header = table[0];
  if (!/^(e-?mail|student)/i.test(header[0] ?? "")) {
    return { ...empty, problems: ['The first column must be "email".'] };
  }
  const labels = header.slice(1).map((label) => label.trim());
  if (labels.length === 0 || labels.some((label) => label === "")) {
    return { ...empty, problems: ["Add one column per question after the email column, e.g. Q1, Q2."] };
  }
  if (new Set(labels.map((l) => l.toLowerCase())).size !== labels.length) {
    return { ...empty, problems: ["Two question columns have the same name."] };
  }
  if (labels.length > MAX_QUESTIONS) {
    return { ...empty, problems: [`An assessment can have at most ${MAX_QUESTIONS} questions.`] };
  }

  let max: (number | null)[] | null = null;
  const rows: ScoreRow[] = [];
  const problems: string[] = [];
  const seen = new Set<string>();
  for (let i = 1; i < table.length; i++) {
    const cells = table[i];
    const line = i + 1;
    const first = (cells[0] ?? "").toLowerCase();
    if (/^max(imum)?( points)?$/.test(first)) {
      max = labels.map((_, index) => toNumber(cells[index + 1]));
      continue;
    }
    if (!EMAIL_PATTERN.test(first)) {
      problems.push(`Line ${line}: "${cells[0] ?? ""}" is not an email address.`);
      continue;
    }
    if (seen.has(first)) {
      problems.push(`Line ${line}: ${first} appears more than once.`);
      continue;
    }
    seen.add(first);
    const points = labels.map((_, index) => toNumber(cells[index + 1]));
    const bad = labels.filter(
      (_, index) => points[index] === null && (cells[index + 1] ?? "").trim() !== ""
    );
    if (bad.length > 0) {
      problems.push(`Line ${line}: ${first} has a score that is not a number (${bad.join(", ")}).`);
      continue;
    }
    rows.push({ line, email: first, points });
  }
  return { labels, max, rows, problems };
}

export type ConceptBreakdown = {
  conceptId: string;
  earned: number;
  max: number;
  lost: number;
  /** Share of the points earned, 0–100. */
  percent: number;
};

/**
 * Groups a student's question scores by concept. Questions without a
 * concept or without a score for this student are left out.
 */
export function breakdownByConcept(
  questions: { id: string; maxPoints: number; conceptId: string | null }[],
  scores: Map<string, number>
): ConceptBreakdown[] {
  const byConcept = new Map<string, { earned: number; max: number }>();
  for (const question of questions) {
    const points = scores.get(question.id);
    if (question.conceptId === null || points === undefined) continue;
    const entry = byConcept.get(question.conceptId) ?? { earned: 0, max: 0 };
    entry.earned += Math.min(points, question.maxPoints);
    entry.max += question.maxPoints;
    byConcept.set(question.conceptId, entry);
  }
  return [...byConcept.entries()]
    .filter(([, entry]) => entry.max > 0)
    .map(([conceptId, { earned, max }]) => ({
      conceptId,
      earned,
      max,
      lost: max - earned,
      percent: Math.round((earned / max) * 100),
    }));
}

/** Overall score in percent over the questions the student has a score for. */
export function totalPercent(
  questions: { id: string; maxPoints: number }[],
  scores: Map<string, number>
): number | null {
  let earned = 0;
  let max = 0;
  for (const question of questions) {
    const points = scores.get(question.id);
    if (points === undefined) continue;
    earned += Math.min(points, question.maxPoints);
    max += question.maxPoints;
  }
  return max === 0 ? null : Math.round((earned / max) * 100);
}

/** Shows 3 instead of 3.0 and 2.5 as 2.5. */
export function formatPoints(value: number): string {
  return Number.isInteger(value) ? String(value) : value.toFixed(1);
}
