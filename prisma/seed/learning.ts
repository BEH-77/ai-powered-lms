// Concepts, six weeks of mastery history, and past / upcoming quizzes.
import { ConceptStatus, MasterySource } from "../../src/generated/prisma/client";
import { CATALOG } from "../../src/lib/ai/catalog";
import { unit } from "../../src/lib/hash";
import { clampMastery } from "../../src/lib/rating";
import { db, dayAt, emailKey, NOW, sid } from "./db";
import type { CourseCode, SeedPeople } from "./people";

const HOUR_MS = 3_600_000;

/** How hard the class finds a concept: subtracted from every student's mastery. */
const CLASS_DIFFICULTY: Record<string, number> = {
  "Nested loops": 20,
  Recursion: 9,
  Loops: 10,
  Functions: 5,
  "Revenue recognition": 15,
  "Accrual vs cash basis": 10,
  "Security dilemma": 13,
  "Liberal institutionalism": 8,
};

/** Fixed values for the two main demo students: [six weeks ago, now]. */
const DEMO_MASTERY: Record<string, Record<string, [number, number]>> = {
  "amine.tazi": {
    "Variables and data types": [80, 92],
    Conditionals: [74, 88],
    Loops: [48, 81],
    Functions: [60, 74],
    Arrays: [52, 66],
    "Time complexity": [58, 72],
    "Nested loops": [30, 38],
    Recursion: [44, 52],
    "Binary trees": [70, 86],
    "Linked lists": [41, 64],
    "Accounting equation": [72, 84],
    "Debits and credits": [55, 68],
    "Revenue recognition": [35, 41],
    "Accrual vs cash basis": [40, 47],
    "Adjusting entries": [50, 58],
  },
  "sara.idrissi": {
    Realism: [66, 83],
    "Liberal institutionalism": [52, 66],
    "Security dilemma": [38, 44],
    "Balance of power": [45, 71],
    Constructivism: [50, 57],
  },
};

type QuizSpec = {
  code: CourseCode;
  title: string;
  /** Days from today; negative = already taken. */
  day: number;
  questions: [concept: string, maxPoints: number][];
};

export const QUIZZES: QuizSpec[] = [
  {
    code: "CSC 1401",
    title: "Quiz 1",
    day: -14,
    questions: [
      ["Variables and data types", 4],
      ["Conditionals", 4],
      ["Loops", 6],
      ["Loops", 6],
    ],
  },
  {
    code: "CSC 1401",
    title: "Quiz 2",
    day: 5,
    questions: [
      ["Loops", 6],
      ["Functions", 8],
      ["Arrays", 6],
    ],
  },
  {
    code: "CSC 2302",
    title: "Quiz 1",
    day: -21,
    questions: [
      ["Time complexity", 4],
      ["Time complexity", 4],
      ["Nested loops", 6],
      ["Recursion", 6],
    ],
  },
  {
    code: "CSC 2302",
    title: "Quiz 2",
    day: -7,
    questions: [
      ["Time complexity", 3],
      ["Time complexity", 3],
      ["Nested loops", 4],
      ["Nested loops", 4],
      ["Recursion", 3],
      ["Binary trees", 3],
    ],
  },
  {
    code: "CSC 2302",
    title: "Quiz 3",
    day: 2,
    questions: [
      ["Nested loops", 6],
      ["Recursion", 6],
      ["Binary trees", 4],
      ["Linked lists", 4],
    ],
  },
  {
    code: "ACC 2301",
    title: "Quiz 1",
    day: -10,
    questions: [
      ["Accounting equation", 5],
      ["Debits and credits", 5],
      ["Revenue recognition", 5],
      ["Accrual vs cash basis", 5],
    ],
  },
  {
    code: "ACC 2301",
    title: "Quiz 2",
    day: 1,
    questions: [
      ["Revenue recognition", 8],
      ["Accrual vs cash basis", 6],
      ["Adjusting entries", 6],
    ],
  },
  {
    code: "IR 1301",
    title: "Quiz 1",
    day: -12,
    questions: [
      ["Realism", 5],
      ["Realism", 5],
      ["Balance of power", 5],
      ["Security dilemma", 5],
    ],
  },
  {
    code: "IR 1301",
    title: "Midterm exam",
    day: 9,
    questions: [
      ["Realism", 6],
      ["Liberal institutionalism", 6],
      ["Security dilemma", 4],
      ["Balance of power", 2],
      ["Constructivism", 2],
    ],
  },
];

export function quizId(code: string, title: string): string {
  return sid("quiz", code, title);
}

export function conceptId(code: string, name: string): string {
  return sid("concept", code, name);
}

/** A student's seeded mastery of a concept, six weeks ago and now. */
export function masteryRange(email: string, concept: string): [number, number] {
  const fixed = DEMO_MASTERY[emailKey(email)]?.[concept];
  if (fixed) return fixed;
  const key = `${email}|${concept}`;
  const now = 44 + unit(key) * 52 - (CLASS_DIFFICULTY[concept] ?? 0);
  const start = now - 6 - unit(`${key}|start`) * 22;
  return [clampMastery(Math.max(12, start)), clampMastery(Math.max(18, now))];
}

export async function seedLearning(people: SeedPeople) {
  // Concepts, already published so students can see them.
  for (const course of CATALOG) {
    const courseId = people.courseId.get(course.code as CourseCode)!;
    for (const c of course.concepts) {
      const data = {
        name: c.name,
        description: c.description,
        emphasized: c.emphasized ?? false,
        status: ConceptStatus.PUBLISHED,
      };
      await db.concept.upsert({
        where: { id: conceptId(course.code, c.name) },
        update: data,
        create: { id: conceptId(course.code, c.name), courseId, ...data },
      });
    }
  }

  // Mastery history: one measurement per week for the last six weeks.
  // Only seeded rows are replaced; anything students did themselves is kept.
  await db.masteryRecord.deleteMany({ where: { id: { startsWith: "seed-mastery-" } } });
  const records = [];
  for (const [key, emails] of people.roster) {
    const code = key.split("/")[0];
    const course = CATALOG.find((c) => c.code === code)!;
    for (const email of emails) {
      for (const c of course.concepts) {
        const [start, end] = masteryRange(email, c.name);
        for (let week = 5; week >= 0; week--) {
          const progress = (5 - week) / 5;
          const wobble =
            week === 0 || week === 5 ? 0 : (unit(`${email}|${c.name}|${week}`) - 0.5) * 8;
          records.push({
            id: sid("mastery", emailKey(email), code, c.name, String(week)),
            studentId: people.userId.get(email)!,
            conceptId: conceptId(code, c.name),
            value: clampMastery(start + (end - start) * progress + wobble),
            source: week === 5 ? MasterySource.BASELINE : MasterySource.PRACTICE,
            recordedAt: new Date(
              NOW.getTime() -
                week * 7 * 24 * HOUR_MS -
                (26 + unit(`${email}|${c.name}|h`) * 20) * HOUR_MS
            ),
          });
        }
      }
    }
  }
  await db.masteryRecord.createMany({ data: records });

  // Quizzes for Section A of each course. Past ones are released.
  for (const quiz of QUIZZES) {
    const id = quizId(quiz.code, quiz.title);
    const data = {
      title: quiz.title,
      scheduledAt: dayAt(quiz.day),
      releasedAt: quiz.day < 0 ? dayAt(quiz.day + 2) : null,
    };
    await db.assessment.upsert({
      where: { id },
      update: data,
      create: {
        id,
        courseId: people.courseId.get(quiz.code)!,
        sectionId: people.sectionId.get(`${quiz.code}/Section A`)!,
        ...data,
      },
    });
    for (const [index, [concept, maxPoints]] of quiz.questions.entries()) {
      const label = `Q${index + 1}`;
      const question = {
        position: index + 1,
        maxPoints,
        conceptId: conceptId(quiz.code, concept),
      };
      await db.assessmentQuestion.upsert({
        where: { assessmentId_label: { assessmentId: id, label } },
        update: question,
        create: {
          id: sid("quizq", quiz.code, quiz.title, label),
          assessmentId: id,
          label,
          ...question,
        },
      });
    }
  }

  return { masteryRecords: records.length };
}
