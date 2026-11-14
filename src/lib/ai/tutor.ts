// "Ask AI": the tutor conversation for students (practice sessions, and
// assignments whose instructor turned it on). Pure rules, shared by the
// simulated tutor and the Groq one, so they can be unit-tested:
// limits, what the model is told, what may be sent, and cleaning its reply.

import { asksForSolution, guidanceFor, helpIntent } from "@/lib/ai/guidance";

/** Longest student message, in characters. */
export const MAX_TUTOR_MESSAGE = 600;
/** Longest reply shown or stored, in characters (the model is also capped in tokens). */
export const MAX_TUTOR_REPLY = 1500;
/** Tokens the model may produce (Qwen3 reasoning included). */
export const MAX_TUTOR_TOKENS = 700;
/** Student messages per assignment (all its questions together). */
export const MAX_PER_ASSIGNMENT = 30;
/** Student messages per day, everywhere. */
export const MAX_PER_DAY = 60;
/** How long to wait for the AI provider. */
export const TUTOR_TIMEOUT_MS = 20_000;
/** Earlier messages of the conversation sent along as context. */
export const HISTORY_TURNS = 6;

export type TutorMode = "assignment" | "practice";

export type TutorTurn = { role: "STUDENT" | "TUTOR"; content: string };

/**
 * Everything the tutor may know. Deliberately no student name, email or id
 * (law 09-08): only the task, the course content and the student's words.
 */
export type TutorInput = {
  mode: TutorMode;
  courseTitle: string;
  /** The question the student is working on, as the instructor wrote it. */
  question: string;
  /** Published concepts of the course (name and short description). */
  concepts: { name: string; description: string }[];
  history: TutorTurn[];
  message: string;
};

export type TutorReply = {
  text: string;
  /** True when a request for the finished answer was turned down without asking the model. */
  refused: boolean;
};

/**
 * Removes Qwen3 reasoning: closed <think>…</think> blocks; an unclosed one to
 * the end (reply cut off while reasoning); and, when only a closing tag is
 * left (the opening one was not sent), everything before it.
 */
export function stripThinking(text: string): string {
  let out = text.replace(/<think>[\s\S]*?<\/think>/gi, "").replace(/<think>[\s\S]*$/i, "");
  const close = out.toLowerCase().lastIndexOf("</think>");
  if (close >= 0) out = out.slice(close + "</think>".length);
  return out.trim();
}

/** The reply as shown and stored: reasoning removed, length capped on a word boundary. */
export function cleanReply(text: string): string {
  const plain = stripThinking(text).replace(/\n{3,}/g, "\n\n").trim();
  if (plain.length <= MAX_TUTOR_REPLY) return plain;
  const cut = plain.slice(0, MAX_TUTOR_REPLY);
  const end = cut.lastIndexOf(" ");
  return `${cut.slice(0, end > MAX_TUTOR_REPLY * 0.8 ? end : MAX_TUTOR_REPLY).trimEnd()}…`;
}

/** Problem with a student message, or null when it can be sent. */
export function messageProblem(message: string): string | null {
  const text = message.trim();
  if (text === "") return "Type a question first.";
  if (text.length > MAX_TUTOR_MESSAGE) return `Keep your question under ${MAX_TUTOR_MESSAGE} characters.`;
  return null;
}

/** Friendly message when a limit is reached, or null. */
export function limitProblem(counts: { today: number; onAssignment: number | null }): string | null {
  if (counts.onAssignment !== null && counts.onAssignment >= MAX_PER_ASSIGNMENT) {
    return `You have used all ${MAX_PER_ASSIGNMENT} Ask AI messages for this assignment. Your guiding hints and the course resources are still there.`;
  }
  if (counts.today >= MAX_PER_DAY) {
    return `You have reached today's limit of ${MAX_PER_DAY} Ask AI messages. It resets tomorrow.`;
  }
  return null;
}

/** The answer a refused request gets on graded work: no model call. */
export const REFUSAL =
  "I can't give you the answer or write any part of your response: this is graded work. " +
  "I can explain a concept, point you to the right idea, or ask you a question that helps you take the next step. " +
  "What have you tried so far?";

/** True when a message on graded work must be refused before reaching the model. */
export function mustRefuse(input: Pick<TutorInput, "mode" | "message">): boolean {
  return input.mode === "assignment" && asksForSolution(input.message);
}

const RULES_ASSIGNMENT = `You are Schola's tutor for a university student working on a GRADED assignment.
Rules you must always follow:
- Never give the final answer, a full solution, the result, or a completed version of any part of the student's response.
- Never write sentences, paragraphs, code or calculations the student could paste into their answer.
- If asked for the answer or to write/check/fix their response, refuse briefly and offer guidance instead.
- You may: explain a concept in general terms, give a hint about which idea or method applies, point to the relevant concept, and ask one guiding question.
- Use only small generic examples that are clearly different from the assignment question.`;

const RULES_PRACTICE = `You are Schola's tutor for a university student doing ungraded practice.
Help them learn: explain concepts, give hints, and ask guiding questions before giving anything away.
Encourage them to try first; do not just hand over the solution to the current question.`;

const STYLE = `Style: answer in the student's language, in at most 120 words, plain text (no markdown headings), friendly and precise.
Do not invent course facts; if something is not covered by the concepts below, say so and suggest asking the instructor.`;

/** System prompt and messages for the model. Only the task, the course content and the student's words. */
export function tutorMessages(input: TutorInput): { role: "system" | "user" | "assistant"; content: string }[] {
  const concepts = input.concepts
    .slice(0, 25)
    .map((c) => `- ${c.name}${c.description ? `: ${c.description.slice(0, 200)}` : ""}`)
    .join("\n");
  const system = [
    input.mode === "assignment" ? RULES_ASSIGNMENT : RULES_PRACTICE,
    STYLE,
    `Course: ${input.courseTitle}`,
    `Current question:\n${input.question.slice(0, 2000)}`,
    concepts ? `Approved course concepts:\n${concepts}` : "",
  ]
    .filter(Boolean)
    .join("\n\n");
  const history = input.history.slice(-HISTORY_TURNS).map((turn) => ({
    role: turn.role === "STUDENT" ? ("user" as const) : ("assistant" as const),
    content: turn.content,
  }));
  // On graded work the rule is repeated right next to the student's words,
  // where models follow it most reliably.
  const message = input.message.trim();
  const last = input.mode === "assignment" ? `${message}\n\n${GRADED_REMINDER}` : message;
  return [{ role: "system", content: system }, ...history, { role: "user", content: last }];
}

export const GRADED_REMINDER =
  "(Tutor reminder: this is graded work. Reply with an explanation of the idea, a hint and one guiding question only. " +
  "Do not state the answer, the result, a formula, equation or recurrence that answers the question, or any text the student could paste.)";

/** Shown instead of a reply that the check found too close to the answer. */
export const WITHHELD =
  "I started to give away too much of the answer there, so I'll hold back: this is graded work. " +
  "Here is a question to help instead: which idea from the course does this question rely on, and what would its first step look like?";

/**
 * The second look at a reply on graded work: does it give away the answer?
 * The reviewer sees only the question and the draft reply.
 */
export function reviewMessages(question: string, reply: string): { role: "system" | "user"; content: string }[] {
  return [
    {
      role: "system",
      content:
        "You check a tutor's reply to a student working on a GRADED assignment. " +
        'Answer with one word: "LEAK" if the reply states the answer, the result, a formula, equation or recurrence that answers the question, ' +
        'a worked solution, or sentences or code the student could paste into their answer; otherwise "OK".',
    },
    { role: "user", content: `Assignment question:\n${question.slice(0, 2000)}\n\nTutor reply:\n${reply}` },
  ];
}

/** The reviewer's verdict; anything unclear counts as a leak (fail closed). */
export function reviewSaysOk(text: string): boolean {
  const verdict = stripThinking(text).trim().toUpperCase();
  return /^OK\b/.test(verdict) && !verdict.includes("LEAK");
}

/** The simulated tutor (AI_MODE=mock): deterministic guidance from the same rules. */
export function mockTutorReply(input: TutorInput): TutorReply {
  if (mustRefuse(input)) return { text: REFUSAL, refused: true };
  const concept = input.concepts[0]?.name ?? "this topic";
  const guidance = guidanceFor(helpIntent(input.message), concept, null);
  const ask =
    input.mode === "assignment"
      ? "Which part of the question are you unsure about?"
      : "Try a first answer, then tell me where you got stuck.";
  return { text: `${guidance} ${ask}`, refused: false };
}
