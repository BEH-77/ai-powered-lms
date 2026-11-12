// Rules behind "Ask Schola" in the simulated AI (FR-022, FR-024): it guides,
// it never writes the answer. Pure functions, so the refusal can be tested.

export const MAX_HELP_MESSAGE = 300;

/** What the "Ask Schola" panel shows after a question was sent. */
export type HelpState =
  | { asked: string; reply: string; refused: boolean }
  | { error: string }
  | null;

/** The questions offered as one-click prompts next to a task (WF-06). */
export const HELP_PROMPTS = ["What is the first step?", "Which definition applies?"] as const;

const SOLUTION_REQUESTS = [
  // "give me the answer", "what's the solution", "show me the code" …
  /\b(give|tell|show|send|provide|write|type|generate)\b.{0,40}\b(answers?|solutions?|code|program|essay|result|response)\b/,
  /\bwhat(?:'s| is| are)\s+(the\s+)?(correct\s+|right\s+|final\s+)?(answers?|solutions?|result)\b/,
  /\b(solve|answer)\s+(it|this|that|the|my|number|question)\b/,
  /\b(do|write|finish|complete|fix)\s+(it|this|that|my|the)\b/,
  /\bfor me\b/,
  /\bjust tell\b/,
  /\bwhich (option|one|choice|letter)\b/,
  /\b(is it|is the answer)\s+[a-d]\b/,
  /\bcorrect (option|answer|choice)\b/,
];

/** True when the message asks for the finished answer rather than for help. */
export function asksForSolution(message: string): boolean {
  const text = message.toLowerCase().replace(/\s+/g, " ").trim();
  return SOLUTION_REQUESTS.some((pattern) => pattern.test(text));
}

export type HelpIntent = "FIRST_STEP" | "DEFINITION" | "CHECK" | "EXAMPLE" | "OTHER";

/** What kind of guidance the student is after. */
export function helpIntent(message: string): HelpIntent {
  const text = message.toLowerCase();
  if (/\b(first step|start|begin|stuck|lost|where do i|how do i)\b/.test(text)) return "FIRST_STEP";
  if (/\b(definition|define|mean|meaning|what is|what are|concept|rule|formula|theorem)\b/.test(text)) {
    return "DEFINITION";
  }
  if (/\b(check|right|correct|sure|verify|wrong|mistake)\b/.test(text)) return "CHECK";
  if (/\bexample\b/.test(text)) return "EXAMPLE";
  return "OTHER";
}

/** Guidance for one intent. It names where to look, never what to write. */
export function guidanceFor(
  intent: HelpIntent,
  conceptName: string,
  sourceLabel: string | null
): string {
  const concept = conceptName.toLowerCase();
  const source = sourceLabel ?? "your course notes";
  switch (intent) {
    case "FIRST_STEP":
      return `Start by saying in your own words what the task asks for. Then find the part of ${source} that deals with ${concept} and note the one rule you think applies.`;
    case "DEFINITION":
      return `This task is about ${concept}. Its definition is in ${source}: read it, close it, then restate it in your own words before you answer.`;
    case "CHECK":
      return `Test your answer on a small example of your own and see whether it still holds. If it breaks, look at which step changed the result.`;
    case "EXAMPLE":
      return `Make up the smallest example you can for ${concept} (two or three values) and work it through by hand before you answer the task itself.`;
    default:
      return `Think about what the task gives you and what it asks for: which idea from ${source} connects the two? If you are still stuck, use "Request hint" for a hint your instructor approved.`;
  }
}

/** Identifiers and numbers of a piece of code, lower-cased, without one-letter names. */
export function codeTokens(code: string): string[] {
  const tokens = code.toLowerCase().match(/[a-z_][a-z0-9_]*|\d+/g) ?? [];
  return [...new Set(tokens.filter((token) => token.length > 1))];
}

/** The code part of a model answer written as "code … } explanation". */
export function codePart(modelAnswer: string): string {
  const end = modelAnswer.lastIndexOf("}");
  return end < 0 ? modelAnswer : modelAnswer.slice(0, end + 1);
}
