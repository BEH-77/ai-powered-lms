import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { mockAi } from "@/lib/ai/mock";
import { coverage, keyTerms, missingIdeas, sentences, wordCount } from "@/lib/ai/text";
import { masteryAfterCheck } from "@/lib/mastery-rules";
import { ratingFor } from "@/lib/rating";

const MODEL =
  "The inner loop body runs n times for each of the n iterations of the outer loop, so the costs multiply: n × n = n² operations, which is O(n²). They would only add, giving O(n), if the loops were written one after the other.";

describe("text analysis used by the simulated AI", () => {
  it("counts words", () => {
    assert.equal(wordCount(""), 0);
    assert.equal(wordCount("  one   two\nthree "), 3);
  });

  it("extracts significant terms and ignores filler words", () => {
    const terms = keyTerms("Revenue is recognised when it is earned, not when the cash is received.");
    assert.deepEqual(terms, ["revenue", "recognised", "earned", "cash", "received"]);
  });

  it("matches different forms of the same word", () => {
    const { matched, ratio } = coverage(
      "Institutions reduce uncertainty.",
      "An institution reduces how uncertain states are."
    );
    assert.deepEqual(matched, ["institutions", "reduce", "uncertainty"]);
    assert.equal(ratio, 1);
  });

  it("splits a model answer into ideas and finds the ones not covered", () => {
    assert.equal(sentences(MODEL).length, 2);
    const gaps = missingIdeas(MODEL, "The inner loop body runs n times for each outer iteration so costs multiply to n² operations.");
    assert.equal(gaps.length, 1);
    assert.match(gaps[0], /one after the other/);
  });
});

describe("rating a free-text explanation (FR-018)", () => {
  const rate = (answer: string) =>
    mockAi.rateExplanation({ modelAnswer: MODEL, answer, sourceLabel: "Lecture 07, slide 12" });

  it("rates a complete explanation Strong", async () => {
    const result = await rate(
      "For each of the n iterations of the outer loop, the inner loop body runs n times, so the costs multiply. That gives n × n = n² operations, which is O(n²). The costs would only add if the two loops were written one after the other."
    );
    assert.equal(ratingFor(result.score), "STRONG");
    assert.match(result.feedback, /^Strong/);
  });

  it("rates a partial explanation Okay and names the missing idea", async () => {
    const result = await rate(
      "The inner loop runs n times for each iteration of the outer loop, so the costs multiply and we get n² operations."
    );
    assert.equal(ratingFor(result.score), "OKAY");
    assert.match(result.feedback, /^Okay/);
    assert.match(result.feedback, /Review Lecture 07, slide 12/);
  });

  it("rates a misconception Weak and points to the source", async () => {
    const result = await rate(
      "When there are two loops I add the cost of each loop, so it takes n plus n steps in total."
    );
    assert.equal(ratingFor(result.score), "WEAK");
    assert.match(result.feedback, /^Weak/);
    assert.match(result.feedback, /costs multiply/);
  });

  it("rates an answer that is too short Weak, even if it drops in the right words", async () => {
    assert.equal(ratingFor((await rate("costs multiply")).score), "WEAK");
    assert.equal(ratingFor((await rate("inner outer loop costs multiply operations iterations")).score), "WEAK");
  });

  it("gives the same rating for the same answer every time", async () => {
    const answer = "The inner loop runs n times for each outer iteration so costs multiply.";
    assert.deepEqual(await rate(answer), await rate(answer));
  });
});

describe("mastery after an understanding check (FR-028)", () => {
  it("uses the score directly when the concept was never rated", () => {
    assert.equal(masteryAfterCheck(null, 75), 75);
  });

  it("moves mastery most of the way toward the new evidence", () => {
    assert.equal(masteryAfterCheck(40, 100), 76);
    assert.equal(masteryAfterCheck(90, 20), 48);
    assert.equal(masteryAfterCheck(60, 60), 60);
  });

  it("stays within 0–100", () => {
    assert.equal(masteryAfterCheck(100, 100), 100);
    assert.equal(masteryAfterCheck(0, 0), 0);
  });
});
