import { groqConfigured, groqTutorReply } from "@/lib/ai/groq";
import { mockAi } from "@/lib/ai/mock";
import type { AiService } from "@/lib/ai/types";

let warned = false;

/** The simulated AI, with the "Ask AI" tutor answered by Groq. */
const groqAi: AiService = { ...mockAi, tutorReply: groqTutorReply };

/**
 * The AI service for this server.
 *  - AI_MODE="mock" (default, and always in tests): everything simulated.
 *  - AI_MODE="groq": the "Ask AI" tutor uses Groq (GROQ_API_KEY, GROQ_MODEL);
 *    every other feature stays simulated.
 * Any other value, or "groq" without its settings, logs one warning and
 * uses the simulation, so no request leaves the server.
 */
export function getAi(): AiService {
  const mode = aiMode();
  if (mode === "groq" && groqConfigured()) return groqAi;
  if (mode !== "mock" && !warned) {
    warned = true;
    console.warn(
      mode === "groq"
        ? 'AI_MODE="groq" needs GROQ_API_KEY and GROQ_MODEL; using the simulated AI (mock) instead.'
        : `AI_MODE="${mode}" is not available; using the simulated AI (mock) instead.`
    );
  }
  return mockAi;
}

function aiMode(): string {
  // Tests always use the simulation, whatever the environment says.
  if (process.env.NODE_ENV === "test" || process.env.NODE_TEST_CONTEXT) return "mock";
  return process.env.AI_MODE ?? "mock";
}

/** True when "Ask AI" answers with the real model. */
export function tutorIsLive(): boolean {
  return aiMode() === "groq" && groqConfigured();
}

/** Shown in the interface wherever AI output appears. */
export const AI_LABEL = "Simulated AI (v1)";
