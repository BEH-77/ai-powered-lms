import { mockTutorReply } from "@/lib/ai/tutor";
import { catalogConcept, catalogCourse } from "@/lib/ai/catalog";
import { answerCourseQuestion, suggestAddition } from "@/lib/ai/course-assistant";
import { nextCriteriaQuestion, proposeRubric } from "@/lib/ai/criteria";
import { draftCorrection, summarizeAnswer } from "@/lib/ai/grading";
import {
  asksForSolution,
  codePart,
  codeTokens,
  guidanceFor,
  helpIntent,
} from "@/lib/ai/guidance";
import { coverage, listWords, missingIdeas, wordCount } from "@/lib/ai/text";
import type {
  AiService,
  ProposedConcept,
  ProposedQuestion,
  SourceRange,
} from "@/lib/ai/types";
import { hash } from "@/lib/hash";
import { citation, displayTitle } from "@/lib/materials";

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

/** Puts the options in a fixed but varied order, so the right answer is not always first. */
function orderOptions(prompt: string, options: { text: string; isCorrect: boolean }[]) {
  const shift = hash(prompt) % options.length;
  return [...options.slice(shift), ...options.slice(0, shift)];
}

/** Picks the page a question is tied to: spread over the concept's first source. */
function sourceFor(sources: SourceRange[], index: number): ProposedQuestion["source"] {
  if (sources.length === 0) return null;
  const source = sources[index % sources.length];
  const span = source.pageEnd - source.pageStart + 1;
  return { materialId: source.materialId, page: source.pageStart + (index % span) };
}

function whereToLook(sources: SourceRange[], name: string): string {
  return sources.length > 0
    ? `Look again at ${citation(sources[0])}. Which sentence there defines ${name.toLowerCase()}?`
    : `Start from the definition of ${name.toLowerCase()} in your course notes.`;
}

export const mockAi: AiService = {
  async nextCriteriaQuestion({ questionTypes, conceptNames, answers }) {
    return nextCriteriaQuestion({ questionTypes, conceptNames, instructorAnswers: answers.length });
  },

  async proposeRubric(input) {
    return proposeRubric(input);
  },

  async draftCorrection(input) {
    return draftCorrection(input);
  },

  async summarizeAnswer(input) {
    return summarizeAnswer(input);
  },

  async suggestResourceAddition(input) {
    // Without a saved class insight, the simulated AI uses what it knows about a demo concept.
    return suggestAddition({
      ...input,
      misconception: input.misconception ?? catalogConcept(input.concept.name)?.misconception ?? null,
    });
  },

  async answerCourseQuestion(input) {
    return answerCourseQuestion(input);
  },

  async explainLostPoints({ conceptName, earned, max }) {
    const share = max === 0 ? 1 : earned / max;
    if (share >= 0.999) return "All correct";
    const known = catalogConcept(conceptName);
    if (share >= 0.8) return "Nearly all correct: a small slip";
    if (share >= 0.6) return "One step mixed up";
    if (known) return `Likely issue: ${known.misconception.toLowerCase()}`;
    return share >= 0.3 ? "Several steps missed on this concept" : "Most points lost on this concept";
  },

  async rateExplanation({ modelAnswer, answer, sourceLabel }) {
    const length = wordCount(answer);
    const review = sourceLabel ? ` Review ${sourceLabel}.` : "";
    if (length < 5) {
      return {
        score: 15,
        feedback: `Weak: the answer is too short to show your understanding. Explain the idea in a few sentences.${review}`,
      };
    }
    const { ratio } = coverage(modelAnswer, answer);
    let score = Math.round(Math.min(100, 20 + ratio * 110));
    // A one-line answer cannot be rated above Weak, however many terms it drops in.
    if (length < 12) score = Math.min(score, 55);
    // Strong means every idea of the model answer is covered: one missing
    // idea caps the rating at Okay.
    const [gap] = missingIdeas(modelAnswer, answer);
    if (gap) score = Math.min(score, 79);
    if (score >= 80) {
      return { score, feedback: "Strong: your explanation covers the key ideas." };
    }
    if (score >= 60) {
      return {
        score,
        feedback: `Okay: you are on the right track, but one idea is missing. ${gap ?? ""}${review}`.trim(),
      };
    }
    return {
      score,
      feedback: `Weak: the main idea is not there yet. ${gap ?? ""}${review}`.trim(),
    };
  },

  async nameMisconception({ conceptName, incorrectAnswers }) {
    const known = catalogConcept(conceptName);
    if (known) {
      const text = known.misconception;
      return `Recurring gap in ${conceptName}: ${text.charAt(0).toLowerCase()}${text.slice(1)}.`;
    }
    return `Recurring gap in ${conceptName}: ${incorrectAnswers.length} incorrect answers point at the same difficulty.`;
  },

  async rateAnswer({ type, modelAnswer, answer, sourceLabel }) {
    if (type === "EXPLANATION") return mockAi.rateExplanation({ modelAnswer, answer, sourceLabel });
    let score: number;
    if (type === "CODE") {
      // Share of the names and keywords of the model solution that the
      // student's code uses. It does not run the code.
      const wanted = codeTokens(codePart(modelAnswer));
      const given = new Set(codeTokens(answer));
      const hit = wanted.filter((token) => given.has(token)).length;
      score = wanted.length === 0 ? 0 : Math.round((hit / wanted.length) * 100);
      if (!/[;{(]/.test(answer)) score = Math.min(score, 40);
    } else {
      // Short answer: a third of the key terms is enough to be on the right track.
      const { ratio } = coverage(modelAnswer, answer);
      score = Math.round(Math.min(100, 30 + ratio * 100));
      if (wordCount(answer) < 2) score = Math.min(score, 40);
    }
    if (score >= 80) return { score, feedback: "Correct: your answer has the key ideas." };
    if (score >= 60) {
      return { score, feedback: "Mostly correct: the main idea is there, but something is missing." };
    }
    return { score, feedback: "Not yet: the main idea is missing." };
  },

  async followUp({ type, conceptName, modelAnswer, answer, sourceLabel }) {
    const look = sourceLabel ? ` Compare it with ${sourceLabel}.` : "";
    if (type === "MCQ") {
      return `You chose "${answer.replace(/[.!?]+$/, "")}". Try that statement on a small example of your own: does it still hold?${look}`;
    }
    if (type === "CODE") {
      return `Trace your code by hand on the smallest input you can think of. Does every path end where it should?${look}`;
    }
    const { missing } = coverage(modelAnswer, answer);
    if (missing.length === 0) {
      return `You name the right terms. Can you connect them in full sentences, one step at a time?${look}`;
    }
    const terms = listWords(missing.slice(0, 2).map((term) => `"${term}"`));
    return `Your answer does not deal with ${terms} yet. What part do they play in ${conceptName.toLowerCase()}?${look}`;
  },

  async guide({ message, conceptName, sourceLabel, graded }) {
    if (asksForSolution(message)) {
      const refusal = graded
        ? "I can't write or solve graded work for you: what you hand in has to be your own."
        : "I won't hand you the finished answer: you learn more by getting there yourself.";
      return {
        refused: true,
        text: `${refusal} Here is a way in instead. ${guidanceFor("FIRST_STEP", conceptName, sourceLabel)}`,
      };
    }
    return { refused: false, text: guidanceFor(helpIntent(message), conceptName, sourceLabel) };
  },

  async generateQuestions({ concept, sources }) {
    const known = catalogConcept(concept.name);
    const name = concept.name;
    const lower = name.toLowerCase();
    const definition = (known?.description ?? concept.description).trim();
    const lookup = whereToLook(sources, name);
    const drafts: Omit<ProposedQuestion, "source">[] = [];

    if (known) {
      const [point1, point2, point3] = known.keyPoints;
      const [pitfall1, pitfall2] = known.pitfalls;
      const q1 = `Which statement about ${lower} is correct?`;
      drafts.push({
        type: "MCQ",
        difficulty: 1,
        prompt: q1,
        modelAnswer: point1,
        explanation: `${point1} The other two statements are common mistakes.`,
        options: orderOptions(q1, [
          { text: point1, isCorrect: true },
          { text: pitfall1, isCorrect: false },
          { text: pitfall2, isCorrect: false },
        ]),
        hints: [known.hint, lookup],
      });
      drafts.push({
        type: "SHORT",
        difficulty: 1,
        prompt: `In one or two sentences, define: ${lower}.`,
        modelAnswer: definition,
        explanation: definition,
        options: [],
        hints: [lookup, "Name the idea first, then say what it does or why it matters."],
      });
      const q3 = `Which of these statements about ${lower} is a common mistake?`;
      drafts.push({
        type: "MCQ",
        difficulty: 2,
        prompt: q3,
        modelAnswer: pitfall1,
        explanation: `"${pitfall1}" is the mistake. In fact: ${point1}`,
        options: orderOptions(q3, [
          { text: pitfall1, isCorrect: true },
          { text: point2, isCorrect: false },
          { text: point3, isCorrect: false },
        ]),
        hints: [known.hint, "Test each statement against a small example of your own."],
      });
      drafts.push({
        type: "EXPLANATION",
        difficulty: 2,
        prompt: `In your own words, explain ${lower} and why it matters.`,
        modelAnswer: `${definition} ${point1} ${point2}`,
        explanation: `A strong answer covers: ${point1} ${point2}`,
        options: [],
        hints: [lookup, known.hint],
      });
      drafts.push({
        type: known.challenge.type,
        difficulty: 3,
        prompt: known.challenge.prompt,
        modelAnswer: known.challenge.modelAnswer,
        explanation: known.challenge.modelAnswer,
        options: [],
        hints: [known.hint, lookup],
      });
      drafts.push({
        type: "EXPLANATION",
        difficulty: 3,
        prompt: `A classmate claims: "${pitfall2}" Explain why this is wrong.`,
        modelAnswer: `The claim is wrong. ${point2} ${point3} ${definition}`,
        explanation: `The claim is a common mistake (${known.misconception.toLowerCase()}). ${point2} ${point3}`,
        options: [],
        hints: [known.hint, "State what is actually true, then show where the claim breaks."],
      });
    } else {
      // A concept the simulated model has no notes on: template questions
      // built from its name and description, for the instructor to edit.
      const model = definition || `(Add what a correct answer about ${lower} must contain.)`;
      drafts.push({
        type: "SHORT",
        difficulty: 1,
        prompt: `In one or two sentences, define: ${lower}.`,
        modelAnswer: model,
        explanation: model,
        options: [],
        hints: [lookup, "Name the idea first, then say what it does or why it matters."],
      });
      drafts.push({
        type: "EXPLANATION",
        difficulty: 2,
        prompt: `In your own words, explain ${lower} and give one example.`,
        modelAnswer: model,
        explanation: model,
        options: [],
        hints: [lookup, "Pick an example from the lecture and say why it fits."],
      });
      drafts.push({
        type: "EXPLANATION",
        difficulty: 3,
        prompt: `Describe one common mistake students make with ${lower} and how to avoid it.`,
        modelAnswer: model,
        explanation: model,
        options: [],
        hints: [lookup, "Think of a case where applying the idea blindly gives a wrong result."],
      });
    }
    return drafts.map((draft, index) => ({ ...draft, source: sourceFor(sources, index) }));
  },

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

  async tutorReply(input) {
    return mockTutorReply(input);
  },
};
