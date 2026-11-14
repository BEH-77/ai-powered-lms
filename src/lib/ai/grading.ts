// The simulated AI's draft corrections (FR-049, FR-050) and answer summaries
// (FR-051). Deterministic: the same answer and rubric always give the same
// draft. It reads wording, not meaning, and it never runs code — which is
// exactly why every draft goes to an instructor before anyone else sees it.
//
// How a draft is built: every criterion of the approved rubric gets a level
// from 0 to 1 for the answer, the points follow the weights, and the passage
// behind the largest loss becomes the evidence excerpt with its rationale.

import { catalogConcept } from "@/lib/ai/catalog";
import { coverage, listWords, sentences, wordCount } from "@/lib/ai/text";

export type GradingQuestion = {
  type: "WRITTEN" | "SHORT" | "CODE";
  prompt: string;
  maxPoints: number;
};
export type GradingCriterion = { name: string; description: string; weight: number };
export type GradingConcept = { name: string; description: string };

export type GradingInput = {
  question: GradingQuestion;
  answer: string;
  /** The instructor-approved rubric; its weights add up to 100. */
  criteria: GradingCriterion[];
  /** The concepts a correct answer must show (the required ones, or all linked ones). */
  concepts: GradingConcept[];
};

export type DraftCorrection = {
  /** 0 to maxPoints, in half points. */
  points: number;
  /** Draft correction comment for the student. */
  comment: string;
  /** Why, for the instructor: the criterion and what the excerpt shows. */
  rationale: string;
  /** The passage of the answer the rationale is about, copied verbatim ("" without an answer). */
  excerpt: string;
  levels: { criterion: string; percent: number }[];
  /**
   * FR-063: draft feedback for the student about the excerpt, with the kind of
   * issue it belongs to. Null when nothing was lost or nothing was answered.
   */
  feedback: { category: string; text: string } | null;
};

export type CriterionKind = "ACCURACY" | "EVIDENCE" | "COUNTER" | "MISTAKES" | "STYLE";

/** What a rubric criterion is about, from its name. Unknown names count as accuracy. */
export function criterionKind(name: string): CriterionKind {
  const text = name.toLowerCase();
  if (/counter|objection/.test(text)) return "COUNTER";
  if (/mistake|error|pitfall/.test(text)) return "MISTAKES";
  if (/writing|clarity|readab|style|presentation|language/.test(text)) return "STYLE";
  if (/evidence|source|reading|citation|reason|justif|cases/.test(text)) return "EVIDENCE";
  return "ACCURACY";
}

/**
 * Wording the simulated grader recognizes for the demo concepts: phrases a
 * correct answer typically uses, and phrases that show the typical error.
 * Lower case. Concepts not listed here are judged by key-term coverage only.
 */
const SIGNS: Record<string, { right: string[]; wrong: string[] }> = {
  "time complexity": {
    right: ["o(", "big-o", "big o"],
    wrong: ["o(2n", "o(2 n", "o(3n", "seconds"],
  },
  "nested loops": {
    right: ["n^2", "n²", "n squared", "multiply", "multiplied", "n times n", "n × n", "n * n", "n*n"],
    wrong: ["o(2n", "add them", "adds them", "o(n) + o(n)", "o(n)+o(n)"],
  },
  recursion: {
    right: ["base case", "calls itself", "call itself", "calling itself"],
    wrong: ["returns 0", "first line of the function", "stops by itself"],
  },
  realism: {
    right: ["anarch", "security", "self-interest", "own interest", "power", "no authority"],
    wrong: ["shared values", "institutions are the main actors"],
  },
  "liberal institutionalism": {
    right: ["institution", "information", "cheating", "repeated", "transaction cost"],
    wrong: ["force states", "world government", "institutions can force"],
  },
  "revenue recognition": {
    right: ["earned", "delivered", "performance obligation", "when the service", "when the goods", "is used"],
    wrong: ["when cash is received", "when the cash", "when it is paid", "when paid"],
  },
  "adjusting entries": {
    right: ["prepaid", "expense", "debit", "credit", "end of the period", "end of the month"],
    wrong: ["no entry", "nothing to record"],
  },
  arrays: {
    right: ["index", "[0]", "length", "for "],
    wrong: ["starts at 1", "index 1 is the first"],
  },
};

const REASON_MARKS =
  /\b(because|since|so|therefore|thus|hence|for each|which means|as a result|without|otherwise|until|when|if)\b/i;
/** A criterion that asks for course resources to be used, going by the instructor's wording. */
const ASKS_FOR_SOURCES = /\b(reading|source|cit(e|es|ed|ation)|lecture|chapter|page|slide|resource|textbook)s?\b/i;
const SOURCE_MARK =
  /\b(reading|lecture|slides?|chapter|page|p\.|pp\.|case study|sheet|textbook|according to)(?=\W|$)/i;
/** The different kinds of course resource an answer refers to. */
function sourcesCited(text: string): number {
  const marks = text.match(new RegExp(SOURCE_MARK.source, "gi")) ?? [];
  return new Set(marks.map((mark) => mark.toLowerCase().replace(/s$/, ""))).size;
}
const COUNTER_MARKS =
  /\b(however|objection|on the other hand|critics?|would (answer|argue|reply|object)|although|counter-?argument|but)\b/i;

/** The answer cut into passages: lines for code, sentences otherwise. */
export function passages(answer: string, code: boolean): string[] {
  const lines = answer
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line !== "");
  return code ? lines : lines.flatMap((line) => sentences(line));
}

function reference(concept: GradingConcept): string {
  const known = catalogConcept(concept.name);
  return [concept.name, known?.description ?? concept.description, ...(known?.keyPoints ?? [])].join(" ");
}

/** The concepts the question is about; all of them when the wording gives no clue. */
function relevantConcepts(question: GradingQuestion, concepts: GradingConcept[]): GradingConcept[] {
  const prompt = question.prompt.toLowerCase();
  const relevant = concepts.filter((concept) => {
    if (prompt.includes(concept.name.toLowerCase())) return true;
    const known = catalogConcept(concept.name);
    const described = `${concept.name} ${known?.description ?? concept.description}`;
    return coverage(described, question.prompt).matched.length >= 2;
  });
  return relevant.length > 0 ? relevant : concepts;
}

type Finding = {
  level: number;
  /** One short sentence for the correction comment; empty when the criterion is met. */
  note: string;
  /** What the excerpt shows, for the rationale. */
  reason: string;
  excerpt: string;
  /** True when the passage shows a typical error rather than a gap. */
  misconception?: boolean;
  /** The kind of issue, for the feedback review queue (FR-063). */
  category?: string;
  /** What the student can do about it, for the draft feedback. */
  advice?: string;
  /**
   * The draft feedback in full, when the grading note (written for the
   * instructor, about every concept) would not read well to the student.
   */
  message?: string;
};

const clamp = (value: number) => Math.max(0, Math.min(1, value));
const first = (parts: string[]) => parts[0] ?? "";
const last = (parts: string[]) => parts[parts.length - 1] ?? "";

/** The passage that best matches a reference text. */
function bestPassage(parts: string[], text: string): string {
  let best = first(parts);
  let bestScore = -1;
  for (const part of parts) {
    const score = coverage(text, part).matched.length;
    if (score > bestScore) {
      best = part;
      bestScore = score;
    }
  }
  return best;
}

function passageWith(parts: string[], signs: string[]): string | null {
  return parts.find((part) => signs.some((sign) => part.toLowerCase().includes(sign))) ?? null;
}

function accuracyOfText(input: GradingInput, parts: string[]): Finding {
  const concepts = relevantConcepts(input.question, input.concepts);
  if (concepts.length === 0) {
    // No concept to check against: judged on how much the answer engages with the question.
    const ratio = coverage(input.question.prompt, input.answer).ratio;
    const level = clamp(0.3 + ratio * 1.4);
    return {
      level,
      note: level >= 0.9 ? "" : "The answer does not fully address what the question asks.",
      reason: "no required concept is set for this assignment, so the answer is compared with the question itself",
      excerpt: bestPassage(parts, input.question.prompt),
      category: "Question not fully addressed",
      advice: "Read the question again and answer each part of it.",
    };
  }
  const answer = input.answer.toLowerCase();
  const findings = concepts.map((concept): Finding => {
    const signs = SIGNS[concept.name.toLowerCase()];
    const { ratio, missing } = coverage(reference(concept), input.answer);
    const wrong = signs ? passageWith(parts, signs.wrong) : null;
    if (wrong) {
      const label = catalogConcept(concept.name)?.misconception ?? "a typical error";
      return {
        level: 0.25,
        note: `Check ${concept.name}: ${label.charAt(0).toLowerCase()}${label.slice(1)}.`,
        reason: `this passage shows a typical error for ${concept.name} (${label.charAt(0).toLowerCase()}${label.slice(1)})`,
        excerpt: wrong,
        misconception: true,
        category: `Typical error: ${concept.name}`,
        advice: `Review ${concept.name} in the course resources and correct this passage.`,
        message:
          `A typical error with ${concept.name} shows in this passage: ` +
          `${label.charAt(0).toLowerCase()}${label.slice(1)}. ` +
          `Review ${concept.name} in the course resources and correct it.`,
      };
    }
    // With known wording: one correct phrase shows the idea, two or more explain it.
    const right = signs ? signs.right.filter((sign) => answer.includes(sign)).length : 0;
    const depth = clamp(ratio / 0.3);
    const level = !signs
      ? 0.2 + 0.8 * clamp(ratio / 0.35)
      : right >= 2
        ? 1
        : right === 1
          ? Math.max(0.6, 0.6 + 0.4 * (depth - 0.5))
          : 0.4 * depth;
    const gaps = signs ? [] : missing.slice(0, 3);
    if (level >= 0.9) {
      return {
        level,
        note: "",
        reason: `this passage carries the main point about ${concept.name}`,
        excerpt: (signs && passageWith(parts, signs.right)) ?? bestPassage(parts, reference(concept)),
      };
    }
    if (level < 0.35) {
      return {
        level,
        note: `${concept.name} is not really addressed.`,
        reason: `${concept.name} is required by the rubric but is not addressed in the answer`,
        excerpt: bestPassage(parts, reference(concept)),
        category: `${concept.name} not addressed`,
        advice: `Add what ${concept.name} means for this question.`,
        message: `${concept.name} is needed for this question, but the answer does not address it. Add what it means here.`,
      };
    }
    return {
      level,
      note: `${concept.name} is named but not explained${gaps.length > 0 ? ` (nothing on ${listWords(gaps)})` : ""}.`,
      reason: `${concept.name} is mentioned here without the explanation the rubric asks for`,
      excerpt: (signs && passageWith(parts, signs.right)) ?? bestPassage(parts, reference(concept)),
      category: `${concept.name} not explained`,
      advice: `Explain ${concept.name} in your own words instead of only naming it.`,
      message: `${concept.name} is named here but not explained. Say in your own words why it applies to this question.`,
    };
  });
  // The weakest concept decides what is shown. A typical error decides the
  // level too; otherwise it is the average, and a concept explained in full
  // carries a question that only touches the others.
  const worst = findings.reduce((a, b) => (b.level < a.level ? b : a));
  const average = findings.reduce((sum, f) => sum + f.level, 0) / findings.length;
  const best = Math.max(...findings.map((f) => f.level));
  const level = worst.misconception ? worst.level : Math.max(average, best * 0.9);
  // When nothing is lost, show the passage that carries the answer.
  const shown = level >= 0.9 ? findings.reduce((a, b) => (b.level > a.level ? b : a)) : worst;
  return {
    ...shown,
    level,
    note:
      level >= 0.9
        ? ""
        : findings
            .map((f) => f.note)
            .filter(Boolean)
            .join(" "),
  };
}

/** The function name a code question asks for, e.g. sum_list from "sum_list(values)". */
function askedFunction(prompt: string): string | null {
  return prompt.match(/\b([A-Za-z_][A-Za-z0-9_]*)\s*\(/)?.[1] ?? null;
}

function accuracyOfCode(input: GradingInput, parts: string[]): Finding {
  const prompt = input.question.prompt.toLowerCase();
  const answer = input.answer;
  if (!/[()]/.test(answer)) {
    return {
      level: 0.15,
      note: "The answer contains no code.",
      reason: "the question asks for code and this answer has none",
      excerpt: first(parts),
      category: "No code",
      advice: "Write the function the question asks for.",
    };
  }
  let level = 1;
  const problems: Finding[] = [];
  const name = askedFunction(input.question.prompt);
  const uses = name ? (answer.match(new RegExp(`\\b${name}\\b`, "g")) ?? []).length : 0;
  if (name && uses === 0) {
    level *= 0.6;
    problems.push({
      level,
      note: `The function is not called ${name} as asked.`,
      reason: `the question asks for a function named ${name}, which this code does not define`,
      excerpt: first(parts),
      category: "Function name",
      advice: `Name the function ${name}, as the question asks.`,
    });
  }
  const loop = parts.find((part) => /^(for|while)\b/.test(part));
  if (/without (using )?(a |any )?loops?|no loops?/.test(prompt) && loop) {
    level *= 0.4;
    problems.push({
      level,
      note: "The question asks for a solution without a loop.",
      reason: "this line is a loop, which the question rules out",
      excerpt: loop,
      misconception: true,
      category: "Loop instead of recursion",
      advice: "Replace the loop with a call of the function on a shorter input.",
    });
  }
  if (/recursi/.test(prompt)) {
    if (name && uses < 2) {
      level *= 0.4;
      problems.push({
        level,
        note: "The function never calls itself, so it is not recursive.",
        reason: "a recursive solution is asked for, and this code contains no recursive call",
        excerpt: loop ?? parts.find((part) => /\breturn\b/.test(part)) ?? first(parts),
        misconception: true,
        category: "No recursive call",
        advice: "Let the function call itself on a smaller input.",
      });
    } else if (!parts.some((part) => /^if\b/.test(part))) {
      level *= 0.6;
      problems.push({
        level,
        note: "There is no base case.",
        reason: "the recursion has no base case that stops the calls",
        excerpt: parts.find((part) => /\breturn\b/.test(part)) ?? first(parts),
        misconception: true,
        category: "Missing base case",
        advice: "Add the case that stops the calls, before the recursive call.",
      });
    }
  }
  if (!/\b(return|print)\b/.test(answer)) {
    level *= 0.7;
    problems.push({
      level,
      note: "Nothing is returned.",
      reason: "the code computes a value but never returns it",
      excerpt: last(parts),
      category: "Missing return statement",
      advice: "Return the value the function computes.",
    });
  }
  if (problems.length === 0) {
    return {
      level: 1,
      note: "",
      reason: "the code has the structure the question asks for (it was not run)",
      excerpt: parts.find((part) => /\breturn\b.*\(/.test(part)) ?? first(parts),
    };
  }
  const worst = problems[problems.length - 1];
  // The feedback is filed under the first real error, e.g. the loop rather than what follows from it.
  const named = problems.find((p) => p.misconception) ?? worst;
  return {
    ...worst,
    level: clamp(level),
    note: problems.map((p) => p.note).join(" "),
    misconception: problems.some((p) => p.misconception),
    category: named.category,
    advice: named.advice,
  };
}

/** A case every solution must handle that the instructor named in the rubric, e.g. an empty list. */
function requiredCase(criteria: GradingCriterion[]): string | null {
  const text = criteria.map((c) => c.description).join(" ");
  return text.match(/\bempty (list|array|string|input)\b/i)?.[0].toLowerCase() ?? null;
}

function evidence(
  input: GradingInput,
  parts: string[],
  accuracy: Finding,
  criterion: GradingCriterion
): Finding {
  const { question, answer } = input;
  const reasoned = REASON_MARKS.test(answer) || /\bo\(/i.test(answer);
  // Course resources are expected where the instructor's criterion asks for them.
  if (question.type === "WRITTEN" && ASKS_FOR_SOURCES.test(criterion.description)) {
    const sources = sourcesCited(answer);
    const level = sources >= 2 ? 1 : sources === 1 ? 0.7 : reasoned ? 0.4 : 0.15;
    return {
      level,
      note:
        sources >= 2
          ? ""
          : sources === 1
            ? "Only one course resource is cited."
            : "No course resource is cited.",
      reason:
        sources === 0
          ? "no course resource is cited in this passage or anywhere else in the answer"
          : "the answer relies on a single course resource",
      excerpt: sources === 0 ? last(parts) : (parts.find((part) => SOURCE_MARK.test(part)) ?? last(parts)),
      category: sources === 0 ? "No course resource cited" : "Single course resource",
      advice:
        sources === 0
          ? "Name the reading, lecture or page your argument relies on."
          : "Support the argument with a second course resource.",
    };
  }
  let level = reasoned ? 1 : 0.3;
  let note = reasoned ? "" : "The answer gives a result without a reason.";
  let reason = "the result is stated here without the reason the rubric asks for";
  let excerpt = last(parts);
  let category = "No reason given";
  let advice = "Add one sentence that says why.";
  let message: string | undefined;
  const edge = question.type === "CODE" ? requiredCase(input.criteria) : null;
  if (edge) {
    const handled =
      /==\s*0\b|\bnot\s+[A-Za-z_]+\b|\[\s*\]|\bempty\b|\.length\s*==\s*0|\bis None\b/.test(answer);
    if (!handled) {
      level *= 0.5;
      note = `${note} The ${edge} is not handled.`.trim();
      reason = `the rubric requires the ${edge} to work, and this base case does not cover it`;
      excerpt = parts.find((part) => /^if\b/.test(part)) ?? first(parts);
      category = `${edge.charAt(0).toUpperCase()}${edge.slice(1)} not handled`;
      advice = `Make sure the function also works for an ${edge}.`;
    }
  }
  // A reason that supports a wrong result earns little.
  if (accuracy.misconception && level > 0.3) {
    level = 0.3;
    note = "The reasoning supports a result that is not correct.";
    reason = "the reason given here leads to the incorrect result";
    excerpt = accuracy.excerpt;
    category = accuracy.category ?? "Reasoning supports a wrong result";
    advice = accuracy.advice ?? "Check the result first, then rebuild the reason.";
    message = accuracy.message;
  }
  return { level, note, reason, excerpt, category, advice, message };
}

function counter(input: GradingInput, parts: string[]): Finding {
  const found = parts.find((part) => COUNTER_MARKS.test(part) && wordCount(part) >= 8);
  return found
    ? { level: 1, note: "", reason: "an opposing view is stated and answered here", excerpt: found }
    : {
        level: 0.2,
        note: "No counterargument is stated and answered.",
        reason: "the answer ends without stating or answering an opposing view",
        excerpt: last(parts),
        category: "No counterargument",
        advice: "State one objection to your position and answer it.",
      };
}

function style(input: GradingInput, parts: string[]): Finding {
  const words = wordCount(input.answer);
  if (input.question.type === "CODE") {
    const laidOut = /\n\s+\S/.test(input.answer);
    return {
      level: laidOut ? 1 : 0.6,
      note: laidOut ? "" : "The code is not laid out on separate, indented lines.",
      reason: "the code is written on one line, which makes it hard to follow",
      excerpt: first(parts),
      category: "Code layout",
      advice: "Put each statement on its own indented line.",
    };
  }
  const expected = input.question.type === "WRITTEN" ? 40 : 12;
  const level = words >= expected ? 1 : words >= expected / 3 ? 0.7 : 0.4;
  return {
    level,
    note: level === 1 ? "" : "The answer is very short for what is asked.",
    reason: `the whole answer is ${words} words, short for this question`,
    excerpt: first(parts),
    category: "Very short answer",
    advice: "Develop the answer: the question asks for more than this.",
  };
}

const levelWord = (level: number) => (level >= 0.9 ? "met" : level >= 0.5 ? "partly met" : "not met");

/** FR-049: a draft correction and score for one answer, from the approved rubric. */
export function draftCorrection(input: GradingInput): DraftCorrection {
  const answer = input.answer.trim();
  if (answer === "") {
    return {
      points: 0,
      comment: "No answer was submitted for this question.",
      rationale: "The student left this question empty.",
      excerpt: "",
      levels: input.criteria.map((criterion) => ({ criterion: criterion.name, percent: 0 })),
      feedback: null,
    };
  }
  const code = input.question.type === "CODE";
  const parts = passages(answer, code);
  const accuracy = code ? accuracyOfCode(input, parts) : accuracyOfText(input, parts);

  const findings = input.criteria.map((criterion) => {
    const kind = criterionKind(criterion.name);
    const finding: Finding =
      kind === "ACCURACY"
        ? accuracy
        : kind === "EVIDENCE"
          ? evidence(input, parts, accuracy, criterion)
          : kind === "COUNTER"
            ? counter(input, parts)
            : kind === "STYLE"
              ? style(input, parts)
              : {
                  level: accuracy.misconception ? 0.2 : 1,
                  note: accuracy.misconception ? "A typical mistake of this topic appears." : "",
                  reason: accuracy.reason,
                  excerpt: accuracy.excerpt,
                  category: accuracy.category,
                  advice: accuracy.advice,
                  message: accuracy.message,
                };
    return { criterion, finding };
  });

  const share = findings.reduce((sum, f) => sum + f.criterion.weight * f.finding.level, 0) / 100;
  const points = Math.round(input.question.maxPoints * clamp(share) * 2) / 2;

  // The excerpt and rationale belong to the criterion that cost the most.
  const main = findings.reduce((a, b) =>
    b.criterion.weight * (1 - b.finding.level) > a.criterion.weight * (1 - a.finding.level) ? b : a
  );
  const lost = findings.some((f) => f.finding.level < 0.9);
  const notes = findings
    .filter((f) => f.finding.level < 0.9 && f.finding.note)
    .map((f) => `${f.criterion.name}: ${levelWord(f.finding.level)}. ${f.finding.note}`);
  // Two criteria of the same kind give the same note; say it once, under the first.
  const said = new Set<string>();
  const unique = notes.filter((note) => {
    const text = note.slice(note.indexOf(". ") + 2);
    if (said.has(text)) return false;
    said.add(text);
    return true;
  });
  const comment = lost
    ? unique.join(" ") || "Some criteria of the rubric are only partly met."
    : "All criteria of the rubric are met.";

  return {
    points,
    comment: comment.length <= 600 ? comment : `${comment.slice(0, 599).trimEnd()}…`,
    rationale: lost
      ? `${main.criterion.name}: ${main.finding.reason}.`
      : `All criteria are met; ${accuracy.reason}.`,
    excerpt: lost ? main.finding.excerpt : accuracy.excerpt,
    levels: findings.map((f) => ({
      criterion: f.criterion.name,
      percent: Math.round(f.finding.level * 100),
    })),
    // FR-063: feedback for the student about the same passage, to be edited and approved.
    feedback:
      lost && main.finding.excerpt !== ""
        ? {
            category: main.finding.category ?? main.criterion.name,
            text:
              main.finding.message ??
              [
                main.finding.note || `This passage does not fully meet “${main.criterion.name}”.`,
                main.finding.advice ?? "",
              ]
                .join(" ")
                .trim(),
          }
        : null,
  };
}

/** FR-051: a concise summary of one student answer, in the student's own words where possible. */
export function summarizeAnswer(input: {
  question: GradingQuestion;
  answer: string;
  concepts: GradingConcept[];
}): string {
  const answer = input.answer.trim();
  if (answer === "") return "The student did not answer this question.";
  const code = input.question.type === "CODE";
  const parts = passages(answer, code);
  // Cuts at the end of a word where there is one in the second half.
  const clip = (text: string, max: number) => {
    if (text.length <= max) return text;
    const cut = text.slice(0, max);
    const space = cut.lastIndexOf(" ");
    return `${(space > max / 2 ? cut.slice(0, space) : cut).trimEnd().replace(/[,;:]$/, "")}…`;
  };
  const size = code
    ? `${parts.length} line${parts.length === 1 ? "" : "s"} of code`
    : `${wordCount(answer)} words in ${parts.length} sentence${parts.length === 1 ? "" : "s"}`;
  const lower = answer.toLowerCase();
  // Only the concepts this question is about, recognized by their usual wording or their name.
  const relevant = relevantConcepts(input.question, input.concepts);
  const named = relevant.filter((concept) => {
    const signs = SIGNS[concept.name.toLowerCase()];
    if (signs && [...signs.right, ...signs.wrong].some((sign) => lower.includes(sign))) return true;
    return concept.name
      .toLowerCase()
      .split(/\s+/)
      .some((word) => word.length > 3 && new RegExp(`\\b${word.slice(0, 5)}`).test(lower));
  });
  const absent = relevant.filter((concept) => !named.includes(concept));
  const opening = code
    ? (parts.find((part) => /^(def|int|void|public|function)\b/.test(part)) ?? first(parts))
    : first(parts);
  const closing = last(parts);
  // A summary has to be shorter than what it summarizes: each quote gets a
  // quarter of the answer (60 to 140 characters, so a short first sentence
  // stays whole), and the ending is only quoted from three passages on.
  const quote = Math.max(60, Math.min(140, Math.floor(answer.length / 4)));
  return [
    `${size.charAt(0).toUpperCase()}${size.slice(1)}.`,
    `Opens with: “${clip(opening, quote)}”`,
    parts.length >= 3 && closing !== opening ? `Ends with: “${clip(closing, quote)}”` : "",
    named.length > 0 ? `Touches on ${listWords(named.map((c) => c.name))}.` : "",
    absent.length > 0 ? `Nothing on ${listWords(absent.map((c) => c.name))}.` : "",
  ]
    .filter(Boolean)
    .join(" ");
}
