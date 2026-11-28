import assert from "node:assert/strict";
import { test } from "node:test";
import { generateLearningText, liveLearningAi } from "@/server/learning-ai";

test("mock mode avoids external calls and provider failures fall back cleanly", async (t) => {
  const original = { AI_MODE: process.env.AI_MODE, GROQ_API_KEY: process.env.GROQ_API_KEY, GROQ_MODEL: process.env.GROQ_MODEL };
  let reply: () => Response = () => Response.json({});
  const provider = t.mock.method(globalThis, "fetch", async (_request: string | URL | Request, init?: RequestInit) => {
    assert.equal(init?.method, "POST");
    assert.equal(init?.cache, "no-store");
    return reply();
  });
  try {
    Object.assign(process.env, { AI_MODE: "mock", GROQ_API_KEY: "test-key", GROQ_MODEL: "test-model" });
    assert.equal(liveLearningAi(), false);
    assert.equal(await generateLearningText("Guide", { prompt: "Test prompt" }), null);
    assert.equal(provider.mock.callCount(), 0);

    process.env.AI_MODE = "groq";
    assert.equal(liveLearningAi(), true);
    reply = () => new Response(null, { status: 503 });
    assert.equal(await generateLearningText("Guide", {}), null);
    reply = () => new Response("not JSON");
    assert.equal(await generateLearningText("Guide", {}), null);
    reply = () => { throw new Error("Connection timed out"); };
    assert.equal(await generateLearningText("Guide", {}), null);
    reply = () => Response.json({ choices: [{ message: { content: "  Scaffold\0  " } }] });
    assert.equal(await generateLearningText("Guide", {}), "Scaffold");
    assert.equal(provider.mock.callCount(), 4);
  } finally {
    for (const [key, value] of Object.entries(original)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
});
