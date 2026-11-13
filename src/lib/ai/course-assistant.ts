import type { GapKind } from "@/lib/coverage";

// Simulated AI for the course teaching assistant (WF-17: FR-058, FR-060).
// Deterministic. It only words what the saved statistics and evidence say:
// every number in an answer is taken from the facts it is given, and it never
// names a student.

// ─── Suggested additions to the course resources (FR-058) ───────────────────

export type SuggestionInput = {
  concept: { name: string; description: string };
  gap: GapKind;
  /** Short label of the typical student error, when one is known. */
  misconception: string | null;
  /** The best existing source, e.g. "Lecture 07 - Algorithm analysis, slides 4–9". */
  source: string | null;
};

const lowerFirst = (text: string) => `${text.charAt(0).toLowerCase()}${text.slice(1)}`;
const withoutStop = (text: string) => text.trim().replace(/[.;:,\s]+$/, "");

/** FR-058: what to add to the course resources for a concept with a gap. */
export function suggestAddition({ concept, gap, misconception, source }: SuggestionInput): string {
  const error = misconception ? ` and the typical error (${withoutStop(lowerFirst(misconception))})` : "";
  if (gap === "UNCOVERED") {
    const about = concept.description ? `: ${withoutStop(lowerFirst(concept.description))}` : "";
    return `Add a short reading or a few slides that introduce ${concept.name}${about}. Include one worked example${error}, so the assignment has a source to cite.`;
  }
  if (gap === "NOT_LINKED") {
    return `Link ${source ?? "the resource that covers it"} to this assignment, or add a resource on ${concept.name} that students can open from it.`;
  }
  return `Add an applied example on ${concept.name}${source ? ` next to ${source}` : ""}: a worked exercise or short case that shows one correct solution${error}.`;
}

// ─── Course chat (FR-060) ───────────────────────────────────────────────────

export type CourseFacts = {
  courseCode: string;
  /** Students enrolled in the course. */
  students: number;
  /** NFR-11: fewer than five students — no class statistic may be given. */
  hidden: boolean;
  /** Current mastery per published concept. */
  concepts: { id: string; name: string; weak: number; students: number; percentWeak: number | null }[];
  /** The saved class insights that were not dismissed. */
  insights: {
    conceptId: string;
    title: string;
    detail: string;
    affected: number;
    answered: number;
    accepted: boolean;
    /** Anonymized answer excerpts kept as evidence. */
    excerpts: number;
  }[];
  /** Graded work, oldest first: imported assessments and assignments with approved grades. */
  work: {
    id: string;
    kind: "assessment" | "assignment";
    title: string;
    concepts: {
      conceptId: string;
      weak: number;
      students: number;
      percentWeak: number | null;
      percentLost: number | null;
    }[];
  }[];
  /** Resource gaps of the course's assignments (FR-057). */
  gaps: { assignmentTitle: string; conceptId: string; conceptName: string; gap: string; suggestion: string }[];
  /** Names on the roster: only used to notice a question about one person. */
  rosterNames: string[];
};

export type CourseAnswer = {
  /** The finding in one line. */
  headline: string;
  text: string;
  /** The concept the answer is about, so a follow-up can refer to it. */
  conceptId: string | null;
  /** Where the evidence behind the answer can be inspected. */
  link:
    | { label: string; view: "insights" | "coverage" | "students" }
    | { label: string; view: "work"; workId: string; workKind: "assessment" | "assignment" }
    | null;
};

const STOP_WORDS = new Set(["the", "of", "a", "an", "and", "in", "to", "for", "on", "with"]);

/** Lower-case words without plural endings: "Nested loops" → nested, loop. */
export function questionWords(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .split(" ")
    .filter((word) => word !== "" && !STOP_WORDS.has(word))
    .map((word) => (word.length > 3 && word.endsWith("s") && !word.endsWith("ss") ? word.slice(0, -1) : word));
}

/** The concept a question names: most of its name's words appear in the question. */
export function conceptIn<T extends { name: string }>(question: string, concepts: T[]): T | null {
  const asked = new Set(questionWords(question));
  let best: { concept: T; share: number; matched: number } | null = null;
  for (const concept of concepts) {
    const words = questionWords(concept.name);
    const matched = words.filter((word) => asked.has(word)).length;
    const share = words.length > 0 ? matched / words.length : 0;
    if (matched === 0 || share < 0.5) continue;
    if (!best || share > best.share || (share === best.share && matched > best.matched)) {
      best = { concept, share, matched };
    }
  }
  return best?.concept ?? null;
}

const ABOUT_PERSON = /\bwho\b|\bwhich students?\b|\bnames? of\b|\bname the\b/i;
const ABOUT_RESOURCES =
  /\b(resources?|materials?|slides?|readings?|lectures?|coverage|covered|uncovered|content gaps?)\b/i;
const ABOUT_WORK =
  /\b(assignments?|problem sets?|papers?|quiz|quizzes|exams?|midterm|assessments?|earlier|previous|last time|over time|trend|improv\w*|marks?|points?|grades?)\b/i;
const ABOUT_WEAKEST =
  /\b(weakest|struggl\w*|hardest|most difficult|most trouble|which (concepts?|topics?)|priorit\w*|falling behind|overview)\b/i;
const FOLLOW_UP = /\b(it|this|that|them|they|those|there|same|why|how|more)\b/i;

const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? "" : "s"}`;
const sentence = (text: string) => (/[.!?”"]$/.test(text.trim()) ? text.trim() : `${text.trim()}.`);

function mentionsPerson(question: string, rosterNames: string[]): boolean {
  if (ABOUT_PERSON.test(question)) return true;
  const asked = new Set(question.toLowerCase().replace(/[^a-z\s]+/g, " ").split(/\s+/));
  return rosterNames.some((name) =>
    name
      .toLowerCase()
      .split(/\s+/)
      .some((part) => part.length >= 4 && asked.has(part))
  );
}

const hiddenAnswer = (facts: CourseFacts): CourseAnswer => ({
  headline: "Class statistics are hidden for this course.",
  text: `${facts.courseCode} has fewer than 5 students, so percentages, counts and common errors are not shown (privacy rule). Questions about the course resources can still be answered.`,
  conceptId: null,
  link: null,
});

/**
 * FR-060: answers one question of an instructor about one course, from that
 * course's saved statistics and evidence. `topicConceptId` is the concept of
 * the previous answer, for follow-ups such as "what about earlier assignments?".
 */
export function answerCourseQuestion(input: {
  question: string;
  facts: CourseFacts;
  topicConceptId?: string | null;
}): CourseAnswer {
  const { question, facts } = input;
  const named = conceptIn(question, facts.concepts);
  const topic = facts.concepts.find((concept) => concept.id === input.topicConceptId) ?? null;

  // Individual students are never discussed in the course chat.
  if (mentionsPerson(question, facts.rosterNames)) {
    return {
      headline: "The course chat does not name students.",
      text: "It answers with class statistics and anonymized evidence only. For one student's concept profile and hint history, open Students.",
      conceptId: named?.id ?? null,
      link: { label: "Open Students →", view: "students" },
    };
  }

  // Resources: no student data involved, so this is answered for any group size.
  if (ABOUT_RESOURCES.test(question)) {
    const concept = named ?? (FOLLOW_UP.test(question) ? topic : null);
    const gaps = concept ? facts.gaps.filter((gap) => gap.conceptId === concept.id) : facts.gaps;
    if (gaps.length === 0) {
      return {
        headline: concept
          ? `No resource gap was found for ${concept.name}.`
          : "No resource gap was found in the assignments of this course.",
        text: "Every concept the assignments cover is mapped to a course resource linked to the assignment, including applied material.",
        conceptId: concept?.id ?? null,
        link: { label: "Open the coverage comparison →", view: "coverage" },
      };
    }
    return {
      headline: concept
        ? `${concept.name}: ${gaps[0].gap.charAt(0).toLowerCase()}${gaps[0].gap.slice(1)}.`
        : `${plural(gaps.length, "resource gap")} in the assignments of this course.`,
      text: gaps
        .slice(0, 3)
        .map((gap) => `${gap.assignmentTitle} · ${gap.conceptName}: ${sentence(gap.gap)} Suggested: ${sentence(gap.suggestion)}`)
        .join("\n"),
      conceptId: concept?.id ?? null,
      link: { label: "Open the coverage comparison →", view: "coverage" },
    };
  }

  if (facts.hidden) return hiddenAnswer(facts);

  // Earlier assignments, quizzes and exams.
  if (ABOUT_WORK.test(question)) {
    const concept = named ?? topic;
    if (facts.work.length === 0) {
      return {
        headline: "No graded work is saved for this course yet.",
        text: "Statistics by assignment or quiz appear once scores are imported or corrections are approved.",
        conceptId: concept?.id ?? null,
        link: null,
      };
    }
    if (concept) {
      const rows = facts.work.flatMap((work) => {
        const stat = work.concepts.find((c) => c.conceptId === concept.id);
        return stat ? [{ work, stat }] : [];
      });
      if (rows.length === 0) {
        return {
          headline: `No graded work has tested ${concept.name} yet.`,
          text: `No question of this course's graded assignments and quizzes is mapped to ${concept.name}.`,
          conceptId: concept.id,
          link: null,
        };
      }
      const line = ({ work, stat }: (typeof rows)[number]) =>
        stat.percentWeak === null
          ? `${work.title}: hidden (fewer than 5 students graded).`
          : `${work.title}: ${stat.weak} of ${stat.students} students under 60% of the points (${stat.percentWeak}%)${
              stat.percentLost === null ? "" : `, ${stat.percentLost}% of the points lost on average`
            }.`;
      const shown = rows.filter((row) => row.stat.percentWeak !== null);
      const latest = rows[rows.length - 1];
      const trend =
        shown.length >= 2
          ? ` From ${shown[0].stat.percentWeak}% to ${shown[shown.length - 1].stat.percentWeak}% of students weak between ${shown[0].work.title} and ${shown[shown.length - 1].work.title}.`
          : "";
      return {
        headline:
          latest.stat.percentWeak === null
            ? `${concept.name} was tested in ${plural(rows.length, "graded piece")} of work.`
            : `${latest.stat.weak} of ${latest.stat.students} students were weak on ${concept.name} in ${latest.work.title}.`,
        text: `${rows.map(line).join("\n")}${trend ? `\n${trend.trim()}` : ""}`,
        conceptId: concept.id,
        link: {
          label: `Open ${latest.work.title} in class insights →`,
          view: "work",
          workId: latest.work.id,
          workKind: latest.work.kind,
        },
      };
    }
    const latest = facts.work[facts.work.length - 1];
    const ranked = latest.concepts
      .filter((c) => c.percentLost !== null)
      .sort((a, b) => (b.percentLost ?? 0) - (a.percentLost ?? 0));
    const nameOf = (id: string) => facts.concepts.find((c) => c.id === id)?.name ?? "a concept";
    if (ranked.length === 0) {
      return {
        headline: `${latest.title}: statistics are hidden.`,
        text: "Fewer than 5 students have a grade for it, so no class statistic is shown (privacy rule).",
        conceptId: null,
        link: null,
      };
    }
    return {
      headline: `${latest.title}: most marks were lost on ${nameOf(ranked[0].conceptId)} (${ranked[0].percentLost}% of its points).`,
      text: ranked
        .map(
          (c) =>
            `${nameOf(c.conceptId)}: ${c.percentLost}% of the points lost, ${c.weak} of ${c.students} students under 60%.`
        )
        .join("\n"),
      conceptId: ranked[0].conceptId,
      link: {
        label: `Open ${latest.title} in class insights →`,
        view: "work",
        workId: latest.id,
        workKind: latest.kind,
      },
    };
  }

  // The weakest concepts of the class.
  if (!named && ABOUT_WEAKEST.test(question)) {
    const ranked = facts.concepts
      .filter((c) => c.percentWeak !== null && c.weak > 0)
      .sort((a, b) => (b.percentWeak ?? 0) - (a.percentWeak ?? 0));
    if (ranked.length === 0) {
      return {
        headline: "No concept has students rated weak right now.",
        text: "Ratings come from practice, understanding checks and assessments; they update as students work.",
        conceptId: null,
        link: { label: "Open class insights →", view: "insights" },
      };
    }
    const [first, ...rest] = ranked.slice(0, 3);
    return {
      headline: `${first.name} is the weakest concept: ${first.weak} of ${first.students} students are rated weak (${first.percentWeak}%).`,
      text:
        rest.length > 0
          ? `Next: ${rest.map((c) => `${c.name} (${c.weak} of ${c.students}, ${c.percentWeak}%)`).join(", ")}.`
          : "No other concept has students rated weak.",
      conceptId: first.id,
      link: { label: "Open class insights →", view: "insights" },
    };
  }

  // One concept: the saved misconception and its evidence, then the mastery numbers.
  const concept = named ?? (FOLLOW_UP.test(question) ? topic : null);
  if (concept) {
    const insight = facts.insights.find((i) => i.conceptId === concept.id);
    const mastery =
      concept.percentWeak === null
        ? ""
        : `${concept.weak} of ${concept.students} students are currently rated weak on ${concept.name}.`;
    if (insight) {
      return {
        headline: `${insight.affected} of ${insight.answered} students made this error.`,
        text: [
          sentence(insight.title),
          sentence(insight.detail),
          mastery,
          insight.accepted ? "" : "This insight is proposed and not reviewed yet.",
        ]
          .filter(Boolean)
          .join(" "),
        conceptId: concept.id,
        link:
          insight.excerpts > 0
            ? {
                label: `View ${plural(insight.excerpts, "highlighted, anonymized answer")} →`,
                view: "insights",
              }
            : { label: "Open class insights →", view: "insights" },
      };
    }
    return {
      headline: mastery || `No rating is saved for ${concept.name} yet.`,
      text: `No recurring misconception is saved for ${concept.name}. Use “Find recurring gaps” in class insights after students have practised it.`,
      conceptId: concept.id,
      link: { label: "Open class insights →", view: "insights" },
    };
  }

  const example =
    [...facts.concepts].sort((a, b) => (b.percentWeak ?? -1) - (a.percentWeak ?? -1))[0]?.name ?? "a concept";
  return {
    headline: "I can answer from this course's saved statistics and evidence.",
    text: `Ask about a concept (for example “Why are students missing ${example}?”), the weakest concepts, an earlier assignment or quiz, or gaps in the course resources.`,
    conceptId: null,
    link: null,
  };
}
