// Things the demo students have already done in Schola: a finished
// understanding check (rated by the simulated AI exactly as the app does).
import { mockAi } from "../../src/lib/ai/mock";
import { OKAY_MIN } from "../../src/lib/rating";
import { db, dayAt, sid } from "./db";
import { conceptId } from "./learning";
import type { CourseCode, SeedPeople } from "./people";
import { questionId } from "./questions";

/** Index of the "explain in your own words" question among a concept's six questions. */
const EXPLAIN_QUESTION = 3;

type SeedCheck = {
  key: string;
  email: string;
  code: CourseCode;
  /** Days from today (negative = past). */
  day: number;
  answers: { concept: string; text: string }[];
};

export const CHECKS: SeedCheck[] = [
  {
    key: "sara-ir-1",
    email: "sara.idrissi@schola.test",
    code: "IR 1301",
    day: -2,
    answers: [
      {
        concept: "Realism",
        text: "Realism holds that states are the main actors in an anarchic international system, where there is no authority above them. Because of that, states pursue power and security to survive and act mainly out of self-interest. It matters because it explains why states compete and distrust each other.",
      },
      {
        concept: "Liberal institutionalism",
        text: "Liberal institutionalism argues that international institutions help states cooperate with each other. Institutions share information, so states are less uncertain about what the others will do and can trust agreements a bit more.",
      },
      {
        concept: "Security dilemma",
        text: "It is when a country feels unsafe and wants more weapons so that it can attack its neighbours first.",
      },
    ],
  },
  {
    key: "amine-dsa-1",
    email: "amine.tazi@schola.test",
    code: "CSC 2302",
    day: -3,
    answers: [
      {
        concept: "Time complexity",
        text: "Time complexity describes how the number of basic operations an algorithm performs grows with the input size n. We write it in Big-O notation, which keeps only the fastest-growing term and drops constant factors, so a single loop over n elements is O(n).",
      },
      {
        concept: "Nested loops",
        text: "When there are two loops, I add the cost of each loop, so two loops of n steps take n plus n steps in total.",
      },
    ],
  },
];

export async function seedActivity(people: SeedPeople) {
  for (const check of CHECKS) {
    const sessionId = sid("check", check.key);
    const startedAt = dayAt(check.day, 18);
    const session = {
      studentId: people.userId.get(check.email)!,
      courseId: people.courseId.get(check.code)!,
      kind: "CHECK" as const,
      startedAt,
      endedAt: new Date(startedAt.getTime() + 14 * 60_000),
    };
    await db.practiceSession.upsert({
      where: { id: sessionId },
      update: session,
      create: { id: sessionId, ...session },
    });

    for (const [position, answer] of check.answers.entries()) {
      const qId = questionId(check.code, answer.concept, EXPLAIN_QUESTION);
      const question = await db.question.findUniqueOrThrow({
        where: { id: qId },
        select: {
          modelAnswer: true,
          difficulty: true,
          sourcePage: true,
          material: { select: { fileName: true } },
        },
      });
      const cId = conceptId(check.code, answer.concept);
      await db.sessionConcept.upsert({
        where: { sessionId_conceptId: { sessionId, conceptId: cId } },
        update: { position, questionId: qId },
        create: { sessionId, conceptId: cId, position, questionId: qId },
      });
      const rating = await mockAi.rateExplanation({
        modelAnswer: question.modelAnswer,
        answer: answer.text,
        sourceLabel: question.material ? question.material.fileName.replace(/\.pdf$/, "") : null,
      });
      const attemptId = sid("attempt", check.key, answer.concept);
      const attempt = {
        sessionId,
        questionId: qId,
        answerText: answer.text,
        isCorrect: rating.score >= OKAY_MIN,
        score: rating.score,
        feedback: rating.feedback,
        difficulty: question.difficulty,
        createdAt: new Date(startedAt.getTime() + (position + 1) * 4 * 60_000),
      };
      await db.attempt.upsert({
        where: { id: attemptId },
        update: attempt,
        create: { id: attemptId, ...attempt },
      });
    }
  }
  return { checks: CHECKS.length };
}
