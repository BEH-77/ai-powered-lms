import "server-only";

export function liveLearningAi() {
  return process.env.AI_MODE === "groq" && Boolean(process.env.GROQ_API_KEY && process.env.GROQ_MODEL);
}

export async function generateLearningText(instructions: string, input: unknown) {
  if (!liveLearningAi()) return null;
  try {
    const response = await fetch("https://api.groq.com/openai/v1/chat/completions", {
      method: "POST",
      headers: { Authorization: `Bearer ${process.env.GROQ_API_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model: process.env.GROQ_MODEL,
        messages: [{ role: "system", content: instructions }, { role: "user", content: JSON.stringify(input) }],
        max_tokens: 650,
        temperature: 0.3,
      }),
      cache: "no-store",
      signal: AbortSignal.timeout(8_000),
    });
    if (!response.ok) return null;
    const data = await response.json() as { choices?: { message?: { content?: unknown } }[] };
    const result = data.choices?.[0]?.message?.content;
    return typeof result === "string" ? result.replaceAll("\0", "").trim().slice(0, 2000) || null : null;
  } catch {
    return null;
  }
}
