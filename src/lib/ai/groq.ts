// Groq (OpenAI-compatible API) for the "Ask AI" tutor, with plain fetch.
// Server only (tests/structure.test.ts keeps it out of client code): the key is read here, sent only to api.groq.com, and never
// logged or returned. Only the task, course content and the student's words
// are sent (see tutorMessages): no names, emails or ids (law 09-08).

import {
  MAX_TUTOR_TOKENS,
  TUTOR_TIMEOUT_MS,
  cleanReply,
  mustRefuse,
  REFUSAL,
  WITHHELD,
  reviewMessages,
  reviewSaysOk,
  tutorMessages,
  type TutorInput,
  type TutorReply,
} from "@/lib/ai/tutor";

const ENDPOINT = "https://api.groq.com/openai/v1/chat/completions";

/** Why the tutor could not answer; each kind has its own friendly message. */
export class TutorUnavailable extends Error {
  constructor(public readonly kind: "timeout" | "busy" | "unavailable" | "config") {
    super(`Ask AI unavailable (${kind})`);
  }
}

export function groqConfigured(): boolean {
  return Boolean(process.env.GROQ_API_KEY && process.env.GROQ_MODEL);
}

export async function groqTutorReply(input: TutorInput): Promise<TutorReply> {
  // Requests for the answer on graded work never reach the model.
  if (mustRefuse(input)) return { text: REFUSAL, refused: true };
  const key = process.env.GROQ_API_KEY;
  const model = process.env.GROQ_MODEL;
  if (!key || !model) throw new TutorUnavailable("config");

  let response: Response;
  try {
    response = await fetch(ENDPOINT, {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model,
        messages: tutorMessages(input),
        max_tokens: MAX_TUTOR_TOKENS,
        temperature: 0.5,
      }),
      signal: AbortSignal.timeout(TUTOR_TIMEOUT_MS),
      cache: "no-store",
    });
  } catch (error) {
    const timedOut = error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError");
    console.warn(`[ask-ai] Groq request ${timedOut ? "timed out" : "failed"}`);
    throw new TutorUnavailable(timedOut ? "timeout" : "unavailable");
  }
  if (!response.ok) {
    // The status only: the body may echo the request, the headers carry nothing we need.
    console.warn(`[ask-ai] Groq answered ${response.status}`);
    throw new TutorUnavailable(response.status === 429 ? "busy" : "unavailable");
  }
  const body = (await response.json().catch(() => null)) as
    | { choices?: { message?: { content?: string } }[] }
    | null;
  const text = cleanReply(body?.choices?.[0]?.message?.content ?? "");
  if (!text) throw new TutorUnavailable("unavailable");
  // Graded work: a second look before the student sees it. A reply that
  // gives the answer away, or one that cannot be checked, is withheld.
  if (input.mode === "assignment" && !(await reviewedOk(key, model, input.question, text))) {
    console.warn("[ask-ai] a reply on graded work was withheld by the check");
    return { text: WITHHELD, refused: true };
  }
  return { text, refused: false };
}

/** True only when the reviewer clearly says the reply does not give the answer away. */
async function reviewedOk(key: string, model: string, question: string, reply: string): Promise<boolean> {
  try {
    const response = await fetch(ENDPOINT, {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({ model, messages: reviewMessages(question, reply), max_tokens: 300, temperature: 0 }),
      signal: AbortSignal.timeout(TUTOR_TIMEOUT_MS),
      cache: "no-store",
    });
    if (!response.ok) return false;
    const body = (await response.json().catch(() => null)) as { choices?: { message?: { content?: string } }[] } | null;
    return reviewSaysOk(body?.choices?.[0]?.message?.content ?? "");
  } catch {
    return false; // fail closed
  }
}
