import { breakdownByConcept } from "@/lib/assessments";
import { MIN_GROUP_SIZE, aggregatePercent } from "@/lib/privacy";
import { OKAY_MIN } from "@/lib/rating";

// Class insights (WF-11): the numbers behind them are counted here, in plain
// code, so they are exact and testable. The AI only words the misconception.
// Every percentage goes through the privacy rule (NFR-11).

// ─── Question statistics (FR-035) ───────────────────────────────────────────

export type ResponseRow = {
  studentId: string;
  questionId: string;
  conceptId: string;
  answer: string;
  isCorrect: boolean;
  at: Date;
  /** True for an answer the student wrote; false for a chosen option. */
  written?: boolean;
};

export type QuestionStat = {
  questionId: string;
  /** Students who answered the question at least once. */
  students: number;
  /** Share of those students who got it right (on any try); null when hidden. */
  percentCorrect: number | null;
  /** Mean number of answers per student; null when hidden. */
  meanAttempts: number | null;
  /** The most frequent incorrect answers, by number of students; empty when hidden. */
  commonIncorrect: { text: string; students: number }[];
};

function normalize(text: string): string {
  return text.toLowerCase().replace(/\s+/g, " ").trim();
}

/** Incorrect answers grouped by wording, most students first. */
export function commonIncorrect(
  rows: ResponseRow[],
  limit = 3
): { text: string; students: number }[] {
  const groups = new Map<string, { text: string; students: Set<string> }>();
  for (const row of rows) {
    if (row.isCorrect) continue;
    const key = normalize(row.answer);
    if (key === "") continue;
    const group = groups.get(key) ?? { text: row.answer.trim(), students: new Set<string>() };
    group.students.add(row.studentId);
    groups.set(key, group);
  }
  return [...groups.values()]
    .map((group) => ({ text: group.text, students: group.students.size }))
    .sort((a, b) => b.students - a.students || a.text.localeCompare(b.text))
    .slice(0, limit);
}

/** FR-035: per-question statistics over the responses of one group of students. */
export function questionStats(rows: ResponseRow[]): QuestionStat[] {
  const byQuestion = new Map<string, ResponseRow[]>();
  for (const row of rows) {
    byQuestion.set(row.questionId, [...(byQuestion.get(row.questionId) ?? []), row]);
  }
  return [...byQuestion.entries()].map(([questionId, own]) => {
    const students = new Set(own.map((r) => r.studentId));
    const correct = new Set(own.filter((r) => r.isCorrect).map((r) => r.studentId));
    const shown = students.size >= MIN_GROUP_SIZE;
    return {
      questionId,
      students: students.size,
      percentCorrect: aggregatePercent(correct.size, students.size),
      meanAttempts: shown ? Math.round((own.length / students.size) * 10) / 10 : null,
      commonIncorrect: shown ? commonIncorrect(own) : [],
    };
  });
}

// ─── Results of one assessment by concept (FR-034, FR-056, FR-061) ──────────

export type AssessmentConceptStat = {
  conceptId: string;
  /** Students with a score on the concept in this assessment. */
  students: number;
  /** Students who earned under 60% of the concept's points (rated Weak). */
  weak: number;
  percentWeak: number | null;
  /** Average share of the concept's points that was lost; null when hidden. */
  percentLost: number | null;
};

export function assessmentConceptStats(
  questions: { id: string; maxPoints: number; conceptId: string | null }[],
  scores: { questionId: string; studentId: string; points: number }[]
): AssessmentConceptStat[] {
  const byStudent = new Map<string, Map<string, number>>();
  for (const score of scores) {
    const own = byStudent.get(score.studentId) ?? new Map<string, number>();
    own.set(score.questionId, score.points);
    byStudent.set(score.studentId, own);
  }
  const totals = new Map<string, { students: number; weak: number; lostShare: number }>();
  for (const own of byStudent.values()) {
    for (const part of breakdownByConcept(questions, own)) {
      const entry = totals.get(part.conceptId) ?? { students: 0, weak: 0, lostShare: 0 };
      entry.students += 1;
      if (part.percent < OKAY_MIN) entry.weak += 1;
      entry.lostShare += part.lost / part.max;
      totals.set(part.conceptId, entry);
    }
  }
  return [...totals.entries()].map(([conceptId, entry]) => ({
    conceptId,
    students: entry.students,
    weak: entry.weak,
    percentWeak: aggregatePercent(entry.weak, entry.students),
    percentLost:
      entry.students >= MIN_GROUP_SIZE
        ? Math.round((entry.lostShare / entry.students) * 100)
        : null,
  }));
}

// ─── Recurring misconceptions (FR-036) ──────────────────────────────────────

/** A concept needs this many affected students, and this share, to be proposed. */
export const MIN_AFFECTED = 3;
export const MIN_AFFECTED_SHARE = 0.3;
export const MAX_EXCERPTS = 3;
export const EXCERPT_LENGTH = 220;

export type InsightCandidate = {
  conceptId: string;
  /** Students with any response on the concept. */
  answered: number;
  /** Students with at least one incorrect response. */
  affected: number;
  /** The most common incorrect answer and how many students gave it. */
  top: { text: string; students: number } | null;
  /** Up to three excerpts from different students, without who wrote them. */
  evidence: { excerpt: string; questionId: string }[];
  /** All incorrect answers, for the AI to name the misconception. */
  incorrectAnswers: string[];
};

/**
 * Removes what could identify a person from an excerpt: email addresses and
 * the names on the course roster. Then shortens it.
 */
export function anonymize(text: string, names: string[] = []): string {
  let out = text.replace(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g, "[email]");
  for (const name of names) {
    for (const part of name.split(/\s+/).filter((p) => p.length > 2)) {
      out = out.replace(new RegExp(`\\b${part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "gi"), "[name]");
    }
  }
  out = out.replace(/\s+/g, " ").trim();
  return out.length > EXCERPT_LENGTH ? `${out.slice(0, EXCERPT_LENGTH - 1)}…` : out;
}

/**
 * FR-036: concepts where a recurring gap shows in the responses. A concept
 * is only proposed when at least five students answered (NFR-11), at least
 * three of them answered incorrectly, and they are at least 30% of those
 * who answered.
 */
export function insightCandidates(rows: ResponseRow[], names: string[] = []): InsightCandidate[] {
  const byConcept = new Map<string, ResponseRow[]>();
  for (const row of rows) {
    byConcept.set(row.conceptId, [...(byConcept.get(row.conceptId) ?? []), row]);
  }
  const candidates: InsightCandidate[] = [];
  for (const [conceptId, own] of byConcept) {
    const answered = new Set(own.map((r) => r.studentId)).size;
    const wrong = own.filter((r) => !r.isCorrect);
    const affected = new Set(wrong.map((r) => r.studentId)).size;
    if (answered < MIN_GROUP_SIZE || affected < MIN_AFFECTED) continue;
    if (affected / answered < MIN_AFFECTED_SHARE) continue;

    // Evidence: what students wrote themselves says more than a chosen
    // option, and longer answers say more than short ones; one per student.
    const seen = new Set<string>();
    const evidence: InsightCandidate["evidence"] = [];
    const ordered = [...wrong].sort(
      (a, b) =>
        Number(b.written ?? false) - Number(a.written ?? false) ||
        b.answer.length - a.answer.length ||
        a.at.getTime() - b.at.getTime()
    );
    for (const row of ordered) {
      if (evidence.length === MAX_EXCERPTS) break;
      const excerpt = anonymize(row.answer, names);
      if (seen.has(row.studentId) || excerpt === "") continue;
      if (evidence.some((e) => e.excerpt === excerpt)) continue;
      seen.add(row.studentId);
      evidence.push({ excerpt, questionId: row.questionId });
    }
    candidates.push({
      conceptId,
      answered,
      affected,
      top: commonIncorrect(wrong, 1)[0] ?? null,
      evidence,
      incorrectAnswers: wrong.map((r) => r.answer),
    });
  }
  return candidates.sort((a, b) => b.affected / b.answered - a.affected / a.answered);
}

/** "18 of 30 students affected • 14 gave the same incorrect answer: “…”" */
export function insightDetail(candidate: InsightCandidate): string {
  if (!candidate.top || candidate.top.students < 2) return "";
  return `${candidate.top.students} gave the same incorrect answer: “${anonymize(candidate.top.text)}”`;
}
