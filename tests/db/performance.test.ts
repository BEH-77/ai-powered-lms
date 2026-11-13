import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import { db } from "@/lib/db";
import { startCheck, submitCheckAnswer } from "@/server/checks";
import { TEST_EMAIL_DOMAIN, cleanUpTestData, demoCourse, disconnect } from "./helpers";

// NFR-04: feedback for at least 95% of 300-word open explanations within 10
// seconds, measured on a sample of 100 requests sent at the same time (the
// reference load is 100 concurrent active users). With the simulated AI this
// measures the application and database part; a real model adds its own time.

const SAMPLE = 100;
const LIMIT_MS = 10_000;

/** A 300-word explanation built from the question's own topic words. */
function explanation(seed: number): string {
  const sentence =
    "The inner loop runs n times for every pass of the outer loop, so the number of steps multiplies and grows with the square of the input size. ";
  const words = `${sentence.repeat(12)} Answer ${seed}.`.split(/\s+/).filter(Boolean);
  return words.slice(0, 300).join(" ");
}

function percentile(values: number[], share: number): number {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.ceil(share * sorted.length) - 1)];
}

describe("performance of open explanations (NFR-04)", () => {
  let studentId = "";
  let courseId = "";
  let conceptIds: string[] = [];

  before(async () => {
    await cleanUpTestData();
    const course = await demoCourse("CSC 2302");
    courseId = course.id;
    const student = await db.user.create({
      data: { email: `load-check${TEST_EMAIL_DOMAIN}`, name: "Load Check", role: "STUDENT" },
    });
    studentId = student.id;
    await db.enrollment.create({ data: { userId: studentId, sectionId: course.sections[0].id } });
    conceptIds = (
      await db.concept.findMany({
        where: { courseId, status: "PUBLISHED", questions: { some: { status: "APPROVED", type: "EXPLANATION" } } },
        select: { id: true },
      })
    ).map((c) => c.id);
    assert.equal(conceptIds.length > 0, true);
  });

  after(async () => {
    await cleanUpTestData();
    await disconnect();
  });

  it(`returns feedback for 95% of ${SAMPLE} concurrent 300-word explanations within 10 s`, async () => {
    // One check per request, so all of them can be answered at the same time.
    const sessions = [];
    for (let i = 0; i < SAMPLE; i += 1) {
      const started = await startCheck(studentId, courseId, [conceptIds[i % conceptIds.length]]);
      assert.equal(started.ok, true);
      if (started.ok) sessions.push(started.sessionId);
    }
    const timings = await Promise.all(
      sessions.map(async (sessionId, i) => {
        const text = explanation(i);
        assert.equal(text.split(" ").length, 300);
        const begin = performance.now();
        const result = await submitCheckAnswer(studentId, sessionId, text);
        const ms = performance.now() - begin;
        assert.equal(result.ok, true, result.ok ? "" : result.error);
        return ms;
      })
    );
    const p95 = percentile(timings, 0.95);
    const within = timings.filter((ms) => ms <= LIMIT_MS).length;
    console.log(
      `    NFR-04: ${SAMPLE} concurrent 300-word explanations — 95th percentile ${Math.round(p95)} ms, ` +
        `slowest ${Math.round(Math.max(...timings))} ms, ${within} of ${SAMPLE} within 10 s`
    );
    assert.equal(within >= 0.95 * SAMPLE, true);
    // Every answer was rated and stored.
    assert.equal(await db.attempt.count({ where: { session: { studentId } } }), SAMPLE);
  });
});
