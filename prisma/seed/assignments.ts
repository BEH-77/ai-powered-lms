// Demo assignments (FR-043, FR-044): one open, one closed (its deadline has
// passed, for grading in later phases), one open in the co-taught course and
// one draft. Re-running the seed puts these four back as written here.
import { fromLocalInput, toLocalInput } from "../../src/lib/dates";
import { db, dayAt, sid } from "./db";
import { conceptId } from "./learning";
import { materialId } from "./materials";
import type { CourseCode, SeedPeople } from "./people";

type SeedAssignment = {
  key: string;
  code: CourseCode;
  section: string;
  by: string;
  title: string;
  instructions: string;
  /** Deadline in days from today (23:59 in the app time zone); null for a draft without one. */
  dueInDays: number | null;
  /** Published this many days from today (negative = past); null for a draft. */
  publishedInDays: number | null;
  questions: {
    type: "WRITTEN" | "SHORT" | "CODE";
    prompt: string;
    maxPoints: number;
    /** Guiding hints the instructor approved for graded work (FR-022). */
    hints?: string[];
    /** The concept the question tests, for the class statistics (FR-056). */
    concept?: string;
  }[];
  materials: string[];
  concepts: string[];
};

export const ASSIGNMENTS: SeedAssignment[] = [
  {
    key: "ir-response-paper-2",
    code: "IR 1301",
    section: "Section A",
    by: "leila.benali@schola.test",
    title: "Response Paper 2",
    instructions:
      "Write 400 to 600 words. Use the assigned reading and the lecture, and name the page or slide you rely on. This is individual work.",
    dueInDays: 4,
    publishedInDays: -3,
    questions: [
      {
        type: "WRITTEN",
        prompt:
          "Realists and liberal institutionalists disagree about why states cooperate. Explain both positions and say which one better explains one example of cooperation discussed in class.",
        maxPoints: 20,
        concept: "Realism",
        hints: ["Start with one sentence for each theory: what does it say makes cooperation possible or hard?", "Choose your example first, then ask what each theory would predict about it."],
      },
    ],
    materials: ["Reading 4 - Realism.pdf", "Lecture 6 - Institutions and cooperation.pdf"],
    concepts: ["Realism", "Liberal institutionalism"],
  },
  {
    key: "dsa-problem-set-3",
    code: "CSC 2302",
    section: "Section A",
    by: "leila.benali@schola.test",
    title: "Problem Set 3",
    instructions:
      "Answer every question. Justify each complexity you state; an answer without a reason earns no points. Code may be written in Python or Java.",
    dueInDays: -2,
    publishedInDays: -9,
    questions: [
      {
        type: "SHORT",
        prompt:
          "A loop runs n times and, inside it, a second loop runs n times. State the time complexity of the whole fragment in big-O notation and give the reason in one sentence.",
        maxPoints: 5,
        concept: "Nested loops",
        hints: ["Count how many times the innermost statement runs when n is 3, then when n is 4."],
      },
      {
        type: "WRITTEN",
        prompt:
          "Explain what a base case is in a recursive function and what happens when it is missing. Use the factorial function as your example.",
        maxPoints: 5,
        concept: "Recursion",
        hints: ["What does the function return when it gets the smallest possible input?"],
      },
      {
        type: "CODE",
        prompt:
          "Write a recursive function sum_list(values) that returns the sum of a list of numbers without using a loop. State its time complexity.",
        maxPoints: 10,
        concept: "Recursion",
        hints: ["Write down what the function should return for an empty list before anything else.", "How can the sum of a list be described using the sum of a shorter list?"],
      },
    ],
    materials: ["Lecture 07 - Algorithm analysis.pdf", "Exercise sheet 4.pdf"],
    concepts: ["Time complexity", "Nested loops", "Recursion"],
  },
  {
    key: "acc-cafe-case",
    code: "ACC 2301",
    section: "Section A",
    by: "hassan.mernissi@schola.test",
    title: "Café case study",
    instructions:
      "Read the café case study first. Show the journal entry for each answer and explain it in one or two sentences.",
    dueInDays: 9,
    publishedInDays: -1,
    questions: [
      {
        type: "WRITTEN",
        prompt:
          "The café sells a 1,200 MAD gift card in December that is used in January. When is the revenue recognized, and why?",
        maxPoints: 10,
        concept: "Revenue recognition",
        hints: ["Ask when the cafe actually delivers what the customer paid for."],
      },
      {
        type: "SHORT",
        prompt:
          "The café pays 6,000 MAD rent in advance for three months. Give the adjusting entry at the end of the first month.",
        maxPoints: 10,
        concept: "Adjusting entries",
      },
    ],
    materials: ["Cafe case study.pdf", "Chapter 3 - Accrual accounting.pdf"],
    concepts: ["Revenue recognition", "Adjusting entries"],
  },
  {
    key: "intro-lab-4",
    code: "CSC 1401",
    section: "Section A",
    by: "leila.benali@schola.test",
    title: "Lab 4 report",
    instructions: "",
    dueInDays: null,
    publishedInDays: null,
    questions: [
      {
        type: "CODE",
        prompt:
          "Write a program that reads ten grades into an array and prints the highest, the lowest and the average.",
        maxPoints: 10,
        concept: "Arrays",
      },
    ],
    materials: ["Lab sheet 4 - Arrays.pdf"],
    concepts: ["Arrays"],
  },
];

export function assignmentId(key: string): string {
  return sid("assignment", key);
}

export function assignmentQuestionId(key: string, position: number): string {
  return sid("assignment-question", key, String(position + 1));
}

export function assignmentHintId(key: string, question: number, hint: number): string {
  return sid("assignment-hint", key, String(question + 1), String(hint + 1));
}

/** 23:59 in the app time zone, `days` days from today. */
function endOfDay(days: number): Date {
  const day = toLocalInput(dayAt(days, 12)).slice(0, 10);
  return fromLocalInput(`${day}T23:59`)!;
}

export async function seedAssignments(people: SeedPeople) {
  for (const item of ASSIGNMENTS) {
    const id = assignmentId(item.key);
    const data = {
      courseId: people.courseId.get(item.code)!,
      sectionId: people.sectionId.get(`${item.code}/${item.section}`)!,
      title: item.title,
      instructions: item.instructions,
      dueAt: item.dueInDays === null ? null : endOfDay(item.dueInDays),
      status: item.publishedInDays === null ? ("DRAFT" as const) : ("PUBLISHED" as const),
      publishedAt: item.publishedInDays === null ? null : dayAt(item.publishedInDays, 9),
      createdById: people.userId.get(item.by)!,
    };
    await db.assignment.upsert({ where: { id }, update: data, create: { id, ...data } });

    for (const [position, question] of item.questions.entries()) {
      const questionId = assignmentQuestionId(item.key, position);
      const { hints = [], concept, ...fields } = question;
      const row = {
        assignmentId: id,
        position,
        ...fields,
        conceptId: concept ? conceptId(item.code, concept) : null,
      };
      await db.assignmentQuestion.upsert({
        where: { id: questionId },
        update: row,
        create: { id: questionId, ...row },
      });
      for (const [hintPosition, text] of hints.entries()) {
        const hintId = assignmentHintId(item.key, position, hintPosition);
        const hint = {
          assignmentQuestionId: questionId,
          position: hintPosition,
          text,
          status: "APPROVED" as const,
        };
        await db.hint.upsert({ where: { id: hintId }, update: hint, create: { id: hintId, ...hint } });
      }
    }
    for (const fileName of item.materials) {
      const link = { assignmentId: id, materialId: materialId(item.code, fileName) };
      await db.assignmentMaterial.upsert({
        where: { assignmentId_materialId: link },
        update: {},
        create: link,
      });
    }
    for (const name of item.concepts) {
      const link = { assignmentId: id, conceptId: conceptId(item.code, name) };
      await db.assignmentConcept.upsert({
        where: { assignmentId_conceptId: link },
        update: {},
        create: link,
      });
    }
  }
  return {
    assignments: ASSIGNMENTS.length,
    published: ASSIGNMENTS.filter((a) => a.publishedInDays !== null).length,
  };
}
