// Demo grading-criteria conversations (FR-045–FR-047): two finished ones with
// an approved rubric and one that has only started. Schola's questions and
// the rubric come from the same code the app uses.
import { nextCriteriaQuestion, proposeRubric } from "../../src/lib/ai/criteria";
import { ASSIGNMENTS, assignmentId } from "./assignments";
import { db, dayAt, sid } from "./db";
import { conceptId } from "./learning";
import type { SeedPeople } from "./people";

type SeedChat = {
  /** Key of the assignment in ./assignments.ts. */
  key: string;
  by: string;
  /** The instructor's answers, in order. Empty = only Schola's first question. */
  answers: string[];
  /** Whether the instructor approved the proposed rubric. */
  approved: boolean;
  /** The conversation took place this many days from today (negative = past). */
  day: number;
};

export const CRITERIA_CHATS: SeedChat[] = [
  {
    key: "ir-response-paper-2",
    by: "leila.benali@schola.test",
    answers: [
      "Contrast realism and liberal institutionalism: what each says about why states cooperate.",
      "Use assigned readings and one counterargument.",
      "Describing only one of the two theories, or saying that institutions can force states to obey.",
      "Writing and clarity should count for about 10%.",
    ],
    approved: true,
    day: -3,
  },
  {
    key: "dsa-problem-set-3",
    by: "leila.benali@schola.test",
    answers: [
      "The time complexity of nested loops (the costs multiply) and recursion with a clear base case.",
      "Every complexity needs a one-sentence reason, and the recursive function must work for an empty list.",
      "Adding the costs of nested loops instead of multiplying them, a missing base case, or a loop where recursion is asked.",
      "Readability matters little here: 10%.",
    ],
    approved: true,
    day: -9,
  },
  {
    key: "acc-cafe-case",
    by: "hassan.mernissi@schola.test",
    answers: [],
    approved: false,
    day: -1,
  },
];

export async function seedCriteria(people: SeedPeople) {
  let messages = 0;
  for (const chat of CRITERIA_CHATS) {
    const item = ASSIGNMENTS.find((a) => a.key === chat.key)!;
    const id = assignmentId(chat.key);
    const instructorId = people.userId.get(chat.by)!;
    const ai = {
      questionTypes: item.questions.map((q) => q.type),
      conceptNames: item.concepts,
    };
    const start = dayAt(chat.day, 10).getTime();

    // Schola asks, the instructor answers, and Schola always has the last word.
    const lines: { author: "SCHOLA" | "INSTRUCTOR"; text: string }[] = [];
    for (const [index, answer] of chat.answers.entries()) {
      lines.push({ author: "SCHOLA", text: nextCriteriaQuestion({ ...ai, instructorAnswers: index }) });
      lines.push({ author: "INSTRUCTOR", text: answer });
    }
    lines.push({
      author: "SCHOLA",
      text: nextCriteriaQuestion({ ...ai, instructorAnswers: chat.answers.length }),
    });

    for (const [index, line] of lines.entries()) {
      const messageId = sid("criteria-message", chat.key, String(index + 1));
      const data = {
        assignmentId: id,
        author: line.author,
        authorId: line.author === "INSTRUCTOR" ? instructorId : null,
        text: line.text,
        createdAt: new Date(start + index * 120_000),
      };
      await db.criteriaMessage.upsert({
        where: { id: messageId },
        update: data,
        create: { id: messageId, ...data },
      });
      messages += 1;
    }

    if (!chat.approved) continue;
    const proposal = proposeRubric({ ...ai, answers: chat.answers });
    const required = proposal.requiredConcepts.map((name) => conceptId(item.code, name));
    await db.$transaction([
      db.rubricCriterion.deleteMany({ where: { assignmentId: id } }),
      db.rubricCriterion.createMany({
        data: proposal.criteria.map((criterion, position) => ({
          assignmentId: id,
          position,
          ...criterion,
        })),
      }),
      db.assignmentConcept.updateMany({ where: { assignmentId: id }, data: { required: false } }),
      db.assignmentConcept.updateMany({
        where: { assignmentId: id, conceptId: { in: required } },
        data: { required: true },
      }),
      db.assignment.update({
        where: { id },
        data: {
          rubricApprovedAt: new Date(start + lines.length * 120_000 + 600_000),
          rubricApprovedById: instructorId,
        },
      }),
    ]);
  }
  return {
    chats: CRITERIA_CHATS.length,
    messages,
    rubrics: CRITERIA_CHATS.filter((c) => c.approved).length,
  };
}
