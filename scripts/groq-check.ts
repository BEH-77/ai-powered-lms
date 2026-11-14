// Checks that the configured Groq model is live: GET /models from the server
// environment. Prints only the status and model ids, never the key or the
// response headers.  Run: npx tsx scripts/groq-check.ts

import "dotenv/config";

const key = process.env.GROQ_API_KEY;
const wanted = process.env.GROQ_MODEL || "qwen/qwen3-32b";

async function main() {
  if (!key) {
    console.log("GROQ_API_KEY is not set in the server environment.");
    process.exitCode = 1;
    return;
  }
  const response = await fetch("https://api.groq.com/openai/v1/models", {
    headers: { Authorization: `Bearer ${key}` },
    signal: AbortSignal.timeout(15_000),
  });
  console.log("GET /models:", response.status, response.statusText);
  if (!response.ok) {
    process.exitCode = 1;
    return;
  }
  const body = (await response.json()) as { data?: { id: string; active?: boolean }[] };
  const ids = (body.data ?? []).map((m) => m.id).sort();
  const qwen = ids.filter((id) => /qwen/i.test(id));
  console.log(`configured model ${wanted}:`, ids.includes(wanted) ? "LISTED (live)" : "NOT LISTED");
  console.log("Qwen models available:", qwen.length ? qwen.join(", ") : "none");
  console.log("models listed in total:", ids.length);
}

main().catch((error: unknown) => {
  // The message only: never the request (which carries the key).
  console.log("Request failed:", error instanceof Error ? error.message : "unknown error");
  process.exitCode = 1;
});
