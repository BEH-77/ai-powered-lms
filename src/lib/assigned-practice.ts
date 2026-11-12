// Rules for the student profile screen (WF-12): practice and feedback an
// instructor gives (FR-041) and the history of hints a student asked for
// (FR-059). Pure functions; the database work is in src/server/student-profiles.ts.

export const MAX_FEEDBACK_NOTE = 1000;

/** FR-041: something must be given — a concept to practise, a note, or both. */
export function assignmentProblem(input: { conceptId: string | null; note: string }): string | null {
  const note = input.note.trim();
  if (!input.conceptId && note === "") {
    return "Choose a concept to practise, write a feedback note, or both.";
  }
  if (note.length > MAX_FEEDBACK_NOTE) {
    return `Keep the note under ${MAX_FEEDBACK_NOTE} characters.`;
  }
  return null;
}

/** Who an assignment is for, as sent by the form: "student:<id>" or "section:<id>". */
export type AssignTarget = { kind: "STUDENT"; id: string } | { kind: "SECTION"; id: string };

export function parseTarget(value: string): AssignTarget | null {
  const [kind, id, ...rest] = value.split(":");
  if (!id || rest.length > 0) return null;
  if (kind === "student") return { kind: "STUDENT", id };
  if (kind === "section") return { kind: "SECTION", id };
  return null;
}

export type AssignedStatus = "NOTE" | "TODO" | "STARTED" | "DONE";

export const ASSIGNED_STATUS_LABEL: Record<AssignedStatus, string> = {
  NOTE: "Feedback note",
  TODO: "To do",
  STARTED: "Started",
  DONE: "Done",
};

/** A practice session on the assigned concept: when it ended and how many answers it has. */
export type ConceptSession = { endedAt: Date | null; answers: number };

/**
 * Whether a student has done assigned practice, from their practice sessions
 * on the concept: done once a session with at least one answer ended after
 * the practice was assigned, started while one is still open. Nothing is stored.
 */
export function assignedStatus(
  assigned: { hasConcept: boolean; createdAt: Date },
  sessions: ConceptSession[]
): AssignedStatus {
  if (!assigned.hasConcept) return "NOTE";
  const done = sessions.some(
    (s) => s.endedAt !== null && s.endedAt >= assigned.createdAt && s.answers > 0
  );
  if (done) return "DONE";
  if (sessions.some((s) => s.endedAt === null)) return "STARTED";
  return "TODO";
}

export type RosterEntry = { name: string; weak: number };

/** Class roster order: most weak concepts first, then by name. */
export function byWeakThenName<T extends RosterEntry>(a: T, b: T): number {
  return b.weak - a.weak || a.name.localeCompare(b.name);
}

export type HintUse = {
  at: Date;
  /** The practice session the hint was asked in; null for a hint outside a session. */
  sessionId: string | null;
  sessionStartedAt: Date | null;
  /** 1-based number of the hint among the question's hints. */
  number: number;
  text: string;
  questionId: string | null;
  questionPrompt: string;
  conceptName: string;
  /** Set for a hint asked on an assignment (graded work) instead of in practice. */
  assignment?: { id: string; title: string } | null;
};

export type HintAttempt = {
  key: string;
  startedAt: Date;
  /** The assignment the hints were asked on; null for a practice session. */
  assignmentTitle: string | null;
  conceptNames: string[];
  questions: {
    questionId: string | null;
    prompt: string;
    conceptName: string;
    hints: { at: Date; number: number; text: string }[];
  }[];
  hintCount: number;
};

/**
 * FR-059: the hints a student requested, grouped by attempt (one practice
 * session) and by question, newest attempt first, hints in the order asked.
 */
export function groupHintUses(uses: HintUse[]): HintAttempt[] {
  const ordered = [...uses].sort((a, b) => a.at.getTime() - b.at.getTime());
  const attempts = new Map<string, HintAttempt>();
  for (const use of ordered) {
    // Hints on an assignment form one attempt per assignment; any other hint
    // outside a session is grouped per day.
    const key =
      use.sessionId ??
      (use.assignment
        ? `assignment-${use.assignment.id}`
        : `day-${use.at.toISOString().slice(0, 10)}`);
    let attempt = attempts.get(key);
    if (!attempt) {
      attempt = {
        key,
        startedAt: use.sessionStartedAt ?? use.at,
        assignmentTitle: use.assignment?.title ?? null,
        conceptNames: [],
        questions: [],
        hintCount: 0,
      };
      attempts.set(key, attempt);
    }
    if (use.conceptName && !attempt.conceptNames.includes(use.conceptName)) {
      attempt.conceptNames.push(use.conceptName);
    }
    let question = attempt.questions.find(
      (q) => q.questionId === use.questionId && q.prompt === use.questionPrompt
    );
    if (!question) {
      question = {
        questionId: use.questionId,
        prompt: use.questionPrompt,
        conceptName: use.conceptName,
        hints: [],
      };
      attempt.questions.push(question);
    }
    question.hints.push({ at: use.at, number: use.number, text: use.text });
    attempt.hintCount += 1;
  }
  return [...attempts.values()].sort((a, b) => b.startedAt.getTime() - a.startedAt.getTime());
}
