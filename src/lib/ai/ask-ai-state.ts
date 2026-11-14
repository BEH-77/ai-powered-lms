import type { AskAiState } from "@/components/shared/ask-ai";
import type { TutorResult } from "@/server/ai-tutor";

/** What the Ask AI panel shows after a server reply (plain data for the client). */
export function toAskAiState(previous: AskAiState, result: TutorResult): AskAiState {
  const plain = (messages: NonNullable<TutorResult["messages"]>) =>
    messages.map(({ id, role, content }) => ({ id, role, content }));
  if (result.ok) return { messages: plain(result.messages), refused: result.refused };
  return { messages: result.messages ? plain(result.messages) : previous.messages, error: result.error };
}
