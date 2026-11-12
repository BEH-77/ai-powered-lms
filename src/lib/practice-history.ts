import { dateTime, shortDate, weekday } from "@/lib/dates";
import type { PdfBlock } from "@/lib/pdf";
import { isDone } from "@/lib/practice";
import { QUESTION_TYPE_LABEL, type QuestionKind } from "@/lib/questions";
import { RATING_LABEL, ratingFor } from "@/lib/rating";

// A student's practice history (WF-07): the short log on the progress page
// and the PDF export with dates, concepts, attempts and hints (FR-032).

export type HistoryAttempt = {
  at: Date;
  questionId: string;
  prompt: string;
  type: QuestionKind;
  conceptName: string;
  difficulty: number;
  answerText: string;
  isCorrect: boolean;
  score: number;
};

export type HistoryHint = { at: Date; text: string; questionId: string | null };

export type HistorySession = {
  id: string;
  kind: "PRACTICE" | "CHECK";
  startedAt: Date;
  endedAt: Date | null;
  courseCode: string;
  courseTitle: string;
  conceptNames: string[];
  attempts: HistoryAttempt[];
  hints: HistoryHint[];
};

export type SessionSummary = {
  title: string;
  questions: number;
  answers: number;
  correct: number;
  hints: number;
  /** "5 questions · 4 correct · 2 hints" */
  detail: string;
};

const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? "" : "s"}`;

export function summarizeSession(session: HistorySession): SessionSummary {
  const asked = [...new Set(session.attempts.map((a) => a.questionId))];
  const correct = asked.filter((id) =>
    session.attempts.some((a) => a.questionId === id && a.isCorrect)
  ).length;
  const closed = asked.filter((id) => isDone(id, session.attempts)).length;
  const check = session.kind === "CHECK";
  const parts = check
    ? [plural(asked.length, "topic")]
    : [plural(closed, "question"), `${correct} correct`];
  if (session.hints.length > 0) parts.push(plural(session.hints.length, "hint"));
  return {
    title: check ? "Understanding check" : (session.conceptNames[0] ?? "Practice"),
    questions: asked.length,
    answers: session.attempts.length,
    correct,
    hints: session.hints.length,
    detail: parts.join(" · "),
  };
}

function clip(text: string, max: number): string {
  const flat = text.replace(/\s+/g, " ").trim();
  return flat.length > max ? `${flat.slice(0, max - 1)}…` : flat;
}

/** The practice-history document: one section per session, newest first. */
export function historyPdfBlocks(input: {
  studentName: string;
  sessions: HistorySession[];
  now: Date;
}): PdfBlock[] {
  const { studentName, sessions, now } = input;
  const blocks: PdfBlock[] = [
    { text: "Practice history", size: 20, bold: true },
    { text: `${studentName} · exported ${dateTime(now)}`, muted: true, spaceBefore: 2 },
    {
      text: "Every practice session and understanding check in Schola, with the date, the concepts, each answer and the hints that were used.",
      muted: true,
      spaceBefore: 2,
    },
  ];
  if (sessions.length === 0) {
    blocks.push({ text: "No practice yet.", spaceBefore: 18 });
    return blocks;
  }

  const totals = sessions.map(summarizeSession);
  blocks.push({
    text: `${plural(sessions.length, "session")} · ${plural(
      totals.reduce((sum, s) => sum + s.answers, 0),
      "answer"
    )} · ${plural(
      totals.reduce((sum, s) => sum + s.hints, 0),
      "hint"
    )}`,
    bold: true,
    spaceBefore: 12,
  });

  sessions.forEach((session, index) => {
    const summary = totals[index];
    const kind = session.kind === "CHECK" ? "Understanding check" : "Practice";
    blocks.push({
      text: `${dateTime(session.startedAt)} — ${kind}: ${session.conceptNames.join(", ") || "—"}`,
      size: 12.5,
      bold: true,
      spaceBefore: 18,
    });
    blocks.push({
      text: `${session.courseCode} ${session.courseTitle} · ${summary.detail}${
        session.endedAt ? "" : " · not finished"
      }`,
      muted: true,
    });

    // Answers and hints in the order they happened.
    const events = [
      ...session.attempts.map((attempt) => ({ at: attempt.at, attempt, hint: null })),
      ...session.hints.map((hint) => ({ at: hint.at, attempt: null, hint })),
    ].sort((a, b) => a.at.getTime() - b.at.getTime());
    let number = 0;
    const seen = new Set<string>();
    for (const event of events) {
      if (event.hint) {
        blocks.push({ text: `Hint used: ${clip(event.hint.text, 300)}`, indent: 14, spaceBefore: 3 });
        continue;
      }
      const attempt = event.attempt!;
      if (!seen.has(attempt.questionId)) {
        seen.add(attempt.questionId);
        number += 1;
        blocks.push({
          text: `${number}. ${clip(attempt.prompt, 400)}`,
          bold: true,
          size: 10.5,
          spaceBefore: 8,
        });
        blocks.push({
          text: `${attempt.conceptName} · ${QUESTION_TYPE_LABEL[attempt.type]} · difficulty ${attempt.difficulty}/3`,
          muted: true,
          size: 9.5,
        });
      }
      const result =
        session.kind === "CHECK"
          ? `${RATING_LABEL[ratingFor(attempt.score)]} (${attempt.score}/100)`
          : `${attempt.isCorrect ? "Correct" : "Not correct"} (${attempt.score}/100)`;
      blocks.push({
        text: `Answer: ${clip(attempt.answerText, 500)}`,
        indent: 14,
        spaceBefore: 3,
      });
      blocks.push({ text: `Result: ${result}`, indent: 14, muted: true, size: 9.5 });
    }
  });
  return blocks;
}

/** File name of the export, e.g. "schola-practice-history-2026-11-12.pdf". */
export function historyFileName(now: Date): string {
  return `schola-practice-history-${now.toISOString().slice(0, 10)}.pdf`;
}

/** "Mon" — the day a log entry happened, or the date when it is older than a week. */
export function logDay(at: Date, now: Date): string {
  const days = (now.getTime() - at.getTime()) / 86_400_000;
  return days < 6
    ? weekday(at)
    : shortDate(at);
}
