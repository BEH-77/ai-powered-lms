// Things the demo students have already done in Schola: finished
// understanding checks and practice sessions, evaluated by the simulated AI
// exactly as the app does.
import { mockAi } from "../../src/lib/ai/mock";
import { citation } from "../../src/lib/materials";
import { evaluateAnswer } from "../../src/lib/practice";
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
  // Two earlier checks, so the progress page can compare "before" and "after" (FR-031).
  {
    key: "sara-ir-0",
    email: "sara.idrissi@schola.test",
    code: "IR 1301",
    day: -16,
    answers: [
      {
        concept: "Realism",
        text: "Realism is about states and how they want power, because every state looks after itself first.",
      },
      {
        concept: "Liberal institutionalism",
        text: "It says that countries should be liberal and follow the rules that other countries make.",
      },
      {
        concept: "Security dilemma",
        text: "It is a dilemma about security between countries that do not like each other very much.",
      },
    ],
  },
  {
    key: "amine-dsa-0",
    email: "amine.tazi@schola.test",
    code: "CSC 2302",
    day: -17,
    answers: [
      {
        concept: "Time complexity",
        text: "Time complexity is how long a program takes to run on my computer, measured in seconds.",
      },
      {
        concept: "Nested loops",
        text: "Nested loops are loops inside loops and they are slower than normal loops.",
      },
    ],
  },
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

type SeedPractice = {
  key: string;
  email: string;
  code: CourseCode;
  concept: string;
  /** Days from today (negative = past). */
  day: number;
  finished: boolean;
  /**
   * One entry per answer, in the order given. `question` is the index among
   * the concept's questions; `give` is the written answer, or "right" /
   * "wrong" for multiple choice. `hint` = a hint was requested before answering.
   */
  answers: { question: number; give: string; hint?: boolean }[];
};

export const PRACTICES: SeedPractice[] = [
  {
    key: "amine-nested-loops-1",
    email: "amine.tazi@schola.test",
    code: "CSC 2302",
    concept: "Nested loops",
    day: -1,
    finished: true,
    answers: [
      { question: 0, give: "wrong" },
      { question: 0, give: "right", hint: true },
      {
        question: 1,
        give: "When one loop runs inside another loop, the inner loop body executes once for every iteration of the outer loop, so the costs multiply.",
      },
      { question: 2, give: "right" },
      {
        question: 3,
        give: "Nested loops are two loops, and you add the cost of each one so it stays linear.",
      },
      {
        question: 3,
        hint: true,
        give: "When one loop runs inside another, the inner body executes once for every combination of iterations, so the costs multiply. Two nested loops that each run n times execute the inner body n × n times, which is O(n²). Two loops written one after the other only add their costs, which stays O(n).",
      },
      {
        question: 4,
        give: "The inner loop runs n times for each of the n iterations of the outer loop, so the costs multiply and we get n × n = n² operations, which is O(n²).",
      },
    ],
  },
  {
    key: "sara-security-dilemma-1",
    email: "sara.idrissi@schola.test",
    code: "IR 1301",
    concept: "Security dilemma",
    day: -1,
    finished: false,
    answers: [
      { question: 0, give: "right" },
      {
        question: 1,
        give: "It is the situation where one state's efforts to increase its own security make other states feel less secure.",
      },
    ],
  },
];

async function seedPractice(people: SeedPeople) {
  for (const practice of PRACTICES) {
    const sessionId = sid("practice", practice.key);
    const startedAt = dayAt(practice.day, 17);
    const cId = conceptId(practice.code, practice.concept);
    const base = {
      studentId: people.userId.get(practice.email)!,
      courseId: people.courseId.get(practice.code)!,
      kind: "PRACTICE" as const,
      startedAt,
    };
    const endedAt = practice.finished
      ? new Date(startedAt.getTime() + (practice.answers.length + 1) * 3 * 60_000)
      : null;
    await db.practiceSession.upsert({
      where: { id: sessionId },
      // An unfinished demo session may have been continued in the app: leave its end alone.
      update: practice.finished ? { ...base, endedAt } : base,
      create: { id: sessionId, ...base, endedAt },
    });
    await db.sessionConcept.upsert({
      where: { sessionId_conceptId: { sessionId, conceptId: cId } },
      update: { position: 0 },
      create: { sessionId, conceptId: cId, position: 0 },
    });

    const hintsTaken = new Map<string, number>();
    for (const [index, answer] of practice.answers.entries()) {
      const qId = questionId(practice.code, practice.concept, answer.question);
      const question = await db.question.findUniqueOrThrow({
        where: { id: qId },
        select: {
          type: true,
          modelAnswer: true,
          difficulty: true,
          sourcePage: true,
          material: { select: { fileName: true } },
          options: { select: { id: true, text: true, isCorrect: true } },
          hints: { where: { status: "APPROVED" }, orderBy: { position: "asc" }, select: { id: true } },
        },
      });
      const at = new Date(startedAt.getTime() + (index + 1) * 3 * 60_000);

      if (answer.hint) {
        const taken = hintsTaken.get(qId) ?? 0;
        const hint = question.hints[taken];
        if (hint) {
          hintsTaken.set(qId, taken + 1);
          const usageId = sid("hintuse", practice.key, String(index));
          const usage = {
            studentId: base.studentId,
            hintId: hint.id,
            sessionId,
            createdAt: new Date(at.getTime() - 60_000),
          };
          await db.hintUsage.upsert({
            where: { id: usageId },
            update: usage,
            create: { id: usageId, ...usage },
          });
        }
      }

      const chosen =
        question.type === "MCQ"
          ? question.options.find((option) => option.isCorrect === (answer.give === "right"))
          : undefined;
      const text = chosen?.text ?? answer.give;
      const evaluated = await evaluateAnswer(
        mockAi,
        {
          type: question.type,
          modelAnswer: question.modelAnswer,
          conceptName: practice.concept,
          sourceLabel:
            question.material && question.sourcePage !== null
              ? citation({
                  fileName: question.material.fileName,
                  pageStart: question.sourcePage,
                  pageEnd: question.sourcePage,
                })
              : null,
        },
        { text, chosenOption: chosen }
      );
      const attemptId = sid("pattempt", practice.key, String(index));
      const attempt = {
        sessionId,
        questionId: qId,
        answerText: text,
        selectedOptionId: chosen?.id ?? null,
        isCorrect: evaluated.isCorrect,
        score: evaluated.score,
        feedback: evaluated.feedback,
        difficulty: question.difficulty,
        createdAt: at,
      };
      await db.attempt.upsert({
        where: { id: attemptId },
        update: attempt,
        create: { id: attemptId, ...attempt },
      });
    }
  }
}

export async function seedActivity(people: SeedPeople) {
  await seedPractice(people);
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
  return { checks: CHECKS.length, practices: PRACTICES.length };
}
