import { mockAi } from "@/lib/ai/mock";
import type { AiService } from "@/lib/ai/types";

let warned = false;

/**
 * The AI service for this server. v1 only ships the simulated AI: with any
 * AI_MODE other than "mock" it logs one warning and still uses the
 * simulation, so no request ever leaves the server.
 */
export function getAi(): AiService {
  const mode = process.env.AI_MODE ?? "mock";
  if (mode !== "mock" && !warned) {
    warned = true;
    console.warn(
      `AI_MODE="${mode}" is not available in Schola v1; using the simulated AI (mock) instead.`
    );
  }
  return mockAi;
}

/** Shown in the interface wherever AI output appears. */
export const AI_LABEL = "Simulated AI (v1)";
