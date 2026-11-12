// The simulated AI's side of the grading-criteria conversation (FR-045,
// FR-046): which question to ask next, and a rubric proposed from the
// instructor's answers. Deterministic. The instructor's own words become the
// descriptions of the criteria: the teacher sets the standard.

import { MAX_CRITERION_DESCRIPTION, type Criterion } from "@/lib/criteria";

export type CriteriaKind = "WRITTEN" | "CODE";

/** Code-style criteria when at least half of the questions are code questions. */
export function criteriaKind(questionTypes: string[]): CriteriaKind {
  const code = questionTypes.filter((type) => type === "CODE").length;
  return questionTypes.length > 0 && code * 2 >= questionTypes.length ? "CODE" : "WRITTEN";
}

function listOf(names: string[]): string {
  if (names.length <= 1) return names.join("");
  return `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}

/** The authoring questions, in the order Schola asks them. */
export function criteriaScript(kind: CriteriaKind, conceptNames: string[]): string[] {
  const linked =
    conceptNames.length > 0 ? ` This assignment is linked to ${listOf(conceptNames)}.` : "";
  return kind === "CODE"
    ? [
        `What must a correct solution do, and which concepts must it show?${linked}`,
        "Which cases or inputs must the solution handle, and must students explain their reasoning (for example the complexity)?",
        "Which mistakes or misunderstandings should lose points?",
        "How much should readability (names, structure, comments) count, compared with correctness?",
      ]
    : [
        `Which concepts must a strong answer contain?${linked}`,
        "What evidence or counterargument is expected?",
        "Which mistakes or misunderstandings should lose points?",
        "How much should writing and clarity count, compared with the content?",
      ];
}

export const CRITERIA_CLOSING =
  "Thank you. I drafted a rubric from your answers; it is beside this conversation. Adjust the names and weights until it matches your standard, then save it. You can keep adding requirements here.";

export const CRITERIA_FOLLOW_UP =
  "Noted. I added it to the rubric proposal. Is there anything else a correct answer must contain?";

/** Schola's next message, given how many answers the instructor has written so far. */
export function nextCriteriaQuestion(input: {
  questionTypes: string[];
  conceptNames: string[];
  instructorAnswers: number;
}): string {
  const script = criteriaScript(criteriaKind(input.questionTypes), input.conceptNames);
  if (input.instructorAnswers < script.length) return script[input.instructorAnswers];
  return input.instructorAnswers === script.length ? CRITERIA_CLOSING : CRITERIA_FOLLOW_UP;
}

const TEMPLATE: Record<CriteriaKind, { name: string; weight: number; fallback: string }[]> = {
  WRITTEN: [
    { name: "Concept accuracy", weight: 40, fallback: "The required concepts are explained correctly." },
    { name: "Evidence from sources", weight: 30, fallback: "Claims are supported by the course resources." },
    { name: "Reasoning", weight: 20, fallback: "The argument follows from the evidence." },
    { name: "Writing and clarity", weight: 10, fallback: "The answer is clear and well organized." },
  ],
  CODE: [
    { name: "Correctness", weight: 50, fallback: "The solution does what the question asks." },
    { name: "Required cases and reasoning", weight: 25, fallback: "The required cases are handled and the reasoning is explained." },
    { name: "Common mistakes avoided", weight: 15, fallback: "The typical mistakes of this topic are avoided." },
    { name: "Readability", weight: 10, fallback: "Names, structure and comments make the code easy to follow." },
  ],
};

function clip(text: string): string {
  const clean = text.trim().replace(/\s+/g, " ");
  return clean.length <= MAX_CRITERION_DESCRIPTION
    ? clean
    : `${clean.slice(0, MAX_CRITERION_DESCRIPTION - 1).trimEnd()}…`;
}

/** A percentage the instructor named for the last criterion, e.g. "about 15%". */
function namedShare(answer: string | undefined): number | null {
  const match = answer?.match(/(\d{1,2})\s*(%|percent)/i);
  if (!match) return null;
  const share = Number(match[1]);
  return share >= 1 && share <= 50 ? share : null;
}

/**
 * FR-046: a rubric proposed from the instructor's answers, in the order of
 * the authoring questions. The weights always add up to 100.
 */
export function proposeRubric(input: {
  questionTypes: string[];
  conceptNames: string[];
  answers: string[];
}): { criteria: Criterion[]; requiredConcepts: string[] } {
  const kind = criteriaKind(input.questionTypes);
  const [concepts, evidence, mistakes, style, ...more] = input.answers.map((a) => a.trim());
  const template = TEMPLATE[kind];

  const first = [concepts, mistakes && kind === "WRITTEN" ? `Loses points for: ${mistakes}` : "", ...more.map((m) => `Also: ${m}`)]
    .filter(Boolean)
    .join(" ");
  const descriptions = [
    first,
    evidence ?? "",
    kind === "CODE" ? (mistakes ?? "") : "",
    style ?? "",
  ];
  const criteria: Criterion[] = template.map((row, index) => ({
    name: row.name,
    description: clip(descriptions[index] || row.fallback),
    weight: row.weight,
  }));

  // "…and one counterargument" in the evidence answer becomes its own criterion.
  if (kind === "WRITTEN" && /counter-?argument|objection/i.test(evidence ?? "")) {
    criteria[2] = {
      name: "Counterargument",
      description: "At least one counterargument is stated and answered.",
      weight: criteria[2].weight,
    };
  }

  // A share named for writing or readability replaces the default 10%.
  const share = namedShare(style);
  if (share !== null && share !== criteria[3].weight) {
    const rest = 100 - criteria[3].weight;
    criteria[3].weight = share;
    for (const criterion of criteria.slice(0, 3)) {
      criterion.weight = Math.max(1, Math.round((criterion.weight * (100 - share)) / rest));
    }
    criteria[0].weight += 100 - criteria.reduce((sum, c) => sum + c.weight, 0);
  }

  // Required concepts: the linked concepts the instructor named; all of them when none was named.
  const said = input.answers.join(" ").toLowerCase();
  const named = input.conceptNames.filter((name) => said.includes(name.toLowerCase()));
  return { criteria, requiredConcepts: named.length > 0 ? named : input.conceptNames };
}
