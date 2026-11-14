import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { tutorIsLive } from "@/lib/ai";
import {
  MAX_PER_ASSIGNMENT,
  MAX_PER_DAY,
  MAX_TUTOR_MESSAGE,
  MAX_TUTOR_REPLY,
  REFUSAL,
  cleanReply,
  limitProblem,
  messageProblem,
  mockTutorReply,
  mustRefuse,
  reviewMessages,
  reviewSaysOk,
  stripThinking,
  tutorMessages,
  type TutorInput,
} from "@/lib/ai/tutor";

const input = (over: Partial<TutorInput> = {}): TutorInput => ({
  mode: "assignment",
  courseTitle: "Data Structures & Algorithms",
  question: "Explain why binary search on a sorted array is O(log n).",
  concepts: [{ name: "Binary search", description: "Halving the search range each step." }],
  history: [],
  message: "Which concept applies here?",
  ...over,
});

describe("Ask AI: Qwen3 reasoning is never shown or stored", () => {
  it("removes <think> blocks", () => {
    assert.equal(stripThinking("<think>The answer is 42.</think>Look at how the range halves."), "Look at how the range halves.");
  });
  it("removes several blocks, across lines, any case", () => {
    assert.equal(stripThinking("<THINK>a\nb</THINK>Hint one. <think>c</think>Hint two."), "Hint one. Hint two.");
  });
  it("removes an unclosed block (a reply cut off while reasoning)", () => {
    assert.equal(stripThinking("Start with the definition. <think>so the answer is"), "Start with the definition.");
    assert.equal(stripThinking("<think>only reasoning, cut off"), "");
  });
  it("drops reasoning that only has its closing tag", () => {
    assert.equal(stripThinking("the answer is 42 because</think>Ask yourself what halves."), "Ask yourself what halves.");
  });
  it("caps the reply length on a word boundary", () => {
    const long = "word ".repeat(1000);
    const cleaned = cleanReply(`<think>x</think>${long}`);
    assert.equal(cleaned.length <= MAX_TUTOR_REPLY + 1, true);
    assert.equal(cleaned.endsWith("…"), true);
  });
});

describe("Ask AI: tutor rules on graded work", () => {
  it("refuses requests for the answer before any model call", () => {
    for (const message of ["Just give me the answer", "Write my response for me", "What is the correct answer?", "solve this question"]) {
      assert.equal(mustRefuse({ mode: "assignment", message }), true, message);
      assert.deepEqual(mockTutorReply(input({ message })), { text: REFUSAL, refused: true });
    }
  });
  it("answers real questions with guidance and a guiding question", () => {
    const reply = mockTutorReply(input({ message: "Where do I start?" }));
    assert.equal(reply.refused, false);
    assert.match(reply.text, /\?$/);
  });
  it("does not refuse in ungraded practice (the system prompt still says: hints first)", () => {
    assert.equal(mustRefuse({ mode: "practice", message: "Just give me the answer" }), false);
  });
  it("tells the model never to give the final answer, with the question and approved concepts as context", () => {
    const [system, user] = tutorMessages(input());
    assert.equal(system.role, "system");
    assert.match(system.content, /Never give the final answer/);
    assert.match(system.content, /Never write sentences, paragraphs, code/);
    assert.match(system.content, /binary search on a sorted array/);
    assert.match(system.content, /Binary search: Halving the search range/);
    assert.equal(user.role, "user");
    assert.match(user.content, /^Which concept applies here\?\n\n\(Tutor reminder/);
  });
  it("sends only the task, course content and the student's words (law 09-08)", () => {
    const messages = tutorMessages(
      input({ history: [{ role: "STUDENT", content: "earlier question" }, { role: "TUTOR", content: "earlier hint" }] })
    );
    const sent = JSON.stringify(messages);
    // The input type has no field for a name, email or id; nothing like one appears.
    assert.doesNotMatch(sent, /@|student(Id)?["']?\s*:|\bcm[a-z0-9]{20,}\b/i);
    assert.deepEqual(
      messages.map((m) => m.role),
      ["system", "user", "assistant", "user"]
    );
  });
});

describe("Ask AI: limits", () => {
  it("checks the message", () => {
    assert.equal(messageProblem("   "), "Type a question first.");
    assert.match(messageProblem("x".repeat(MAX_TUTOR_MESSAGE + 1)) ?? "", /under/);
    assert.equal(messageProblem("What is a heap?"), null);
  });
  it("stops at the per-assignment and per-day limits with a friendly message", () => {
    assert.equal(limitProblem({ today: 0, onAssignment: 0 }), null);
    assert.match(limitProblem({ today: 1, onAssignment: MAX_PER_ASSIGNMENT }) ?? "", /for this assignment/);
    assert.match(limitProblem({ today: MAX_PER_DAY, onAssignment: null }) ?? "", /today's limit/);
    assert.equal(limitProblem({ today: MAX_PER_DAY - 1, onAssignment: null }), null);
  });
});

describe("Ask AI: tests always use the simulated AI", () => {
  it("ignores AI_MODE=groq under the test runner", () => {
    const saved = { mode: process.env.AI_MODE, key: process.env.GROQ_API_KEY, model: process.env.GROQ_MODEL };
    // Fully configured for Groq: the guard alone must keep the simulation.
    process.env.AI_MODE = "groq";
    process.env.GROQ_API_KEY = "test-key-not-real";
    process.env.GROQ_MODEL = "qwen/test";
    try {
      assert.equal(tutorIsLive(), false);
    } finally {
      for (const [name, value] of [["AI_MODE", saved.mode], ["GROQ_API_KEY", saved.key], ["GROQ_MODEL", saved.model]] as const) {
        if (value === undefined) delete process.env[name];
        else process.env[name] = value;
      }
    }
  });
});

describe("Ask AI: the check of replies on graded work", () => {
  it("repeats the graded-work rule next to the student's message, only on assignments", () => {
    const graded = tutorMessages(input()).at(-1)!;
    assert.match(graded.content, /^Which concept applies here\?\n\n\(Tutor reminder: this is graded work/);
    const practice = tutorMessages(input({ mode: "practice" })).at(-1)!;
    assert.equal(practice.content, "Which concept applies here?");
  });
  it("shows a reply only when the reviewer clearly says OK (fails closed)", () => {
    assert.equal(reviewSaysOk("OK"), true);
    assert.equal(reviewSaysOk("<think>it only hints</think>OK."), true);
    assert.equal(reviewSaysOk("LEAK"), false);
    assert.equal(reviewSaysOk("OK, but it is a LEAK"), false);
    assert.equal(reviewSaysOk(""), false);
    assert.equal(reviewSaysOk("Looks fine to me"), false);
    assert.equal(reviewSaysOk("OKAY"), false);
  });
  it("gives the reviewer only the question and the draft reply", () => {
    const [system, user] = reviewMessages("Prove X.", "Think about Y.");
    assert.match(system.content, /"LEAK"/);
    assert.equal(user.content, "Assignment question:\nProve X.\n\nTutor reply:\nThink about Y.");
  });
});
