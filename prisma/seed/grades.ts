// Demo corrections (FR-049 – FR-055) for the closed "Problem Set 3": a draft
// for every submission, made by the same grader the app uses. Five are already
// approved — four exactly as drafted, one with the instructor's own score and
// comment next to the AI's — and two wait for review. Five approved corrections
// are what the class statistics of an assignment need (NFR-11, FR-056).
import { catalogConcept } from "../../src/lib/ai/catalog";
import { proposeRubric } from "../../src/lib/ai/criteria";
import { draftCorrection } from "../../src/lib/ai/grading";
import { ASSIGNMENTS, assignmentId, assignmentQuestionId } from "./assignments";
import { CRITERIA_CHATS } from "./criteria";
import { db, emailKey, sid } from "./db";
import type { SeedPeople } from "./people";
import { SUBMISSIONS } from "./submissions";

const GRADED = "dsa-problem-set-3";

/** What the instructor decided, for the corrections that are already approved. */
const APPROVED: Record<string, { question: number; points: number; comment: string }[]> = {
  // Approved as drafted.
  "yasmine.alaoui@schola.test": [],
  "karim.fassi@schola.test": [],
  "youssef.elamrani@schola.test": [],
  "imane.lahlou@schola.test": [],
  // The instructor was stricter than the AI on question 2.
  "amine.tazi@schola.test": [
    {
      question: 1,
      points: 3,
      comment:
        "You name the base case but do not say what happens without it: the calls never stop and the stack overflows. See Lecture 07.",
    },
  ],
};

/** Approved corrections that are already released to the student. */
const RELEASED = ["amine.tazi@schola.test"];

export async function seedGrades(people: SeedPeople) {
  const assignment = ASSIGNMENTS.find((a) => a.key === GRADED)!;
  const chat = CRITERIA_CHATS.find((c) => c.key === GRADED)!;
  const rubric = proposeRubric({
    questionTypes: assignment.questions.map((q) => q.type),
    conceptNames: assignment.concepts,
    answers: chat.answers,
  });
  const concepts = rubric.requiredConcepts.map((name) => ({
    name,
    description: catalogConcept(name)?.description ?? "",
  }));
  const stored = await db.assignment.findUniqueOrThrow({
    where: { id: assignmentId(GRADED) },
    select: { dueAt: true },
  });
  // Drafted five minutes after the deadline.
  const generatedAt = new Date(stored.dueAt!.getTime() + 5 * 60_000);
  const approver = people.userId.get("leila.benali@schola.test")!;

  let drafts = 0;
  let approved = 0;
  let released = 0;
  for (const submission of SUBMISSIONS) {
    if (submission.key !== GRADED || !submission.submitted) continue;
    const decided = APPROVED[submission.student];
    const gradeId = sid("grade", GRADED, emailKey(submission.student));
    const approvedAt = new Date(generatedAt.getTime() + 20 * 3_600_000);
    // FR-055: Amine's approved grade is already released, so the demo student
    // sees a grade. Yasmine's is approved and still waits for its release.
    const isReleased = RELEASED.includes(submission.student);
    const grade = {
      submissionId: sid("submission", GRADED, emailKey(submission.student)),
      status: decided ? ("APPROVED" as const) : ("DRAFT" as const),
      generatedAt,
      approvedAt: decided ? approvedAt : null,
      approvedById: decided ? approver : null,
      releasedAt: decided && isReleased ? new Date(approvedAt.getTime() + 2 * 3_600_000) : null,
      releasedById: decided && isReleased ? approver : null,
    };
    if (decided && isReleased) released += 1;
    await db.grade.upsert({ where: { id: gradeId }, update: grade, create: { id: gradeId, ...grade } });

    for (const [position, question] of assignment.questions.entries()) {
      const draft = draftCorrection({
        question,
        answer: submission.answers[position] ?? "",
        criteria: rubric.criteria,
        concepts,
      });
      const revised = decided?.find((d) => d.question === position);
      const item = {
        aiPoints: draft.points,
        aiComment: draft.comment,
        rationale: draft.rationale,
        excerpt: draft.excerpt,
        // An approved correction always carries the instructor's final values.
        finalPoints: decided ? (revised?.points ?? draft.points) : null,
        finalComment: decided ? (revised?.comment ?? draft.comment) : null,
        // Re-seeding puts the demo corrections back as written.
        summary: null,
      };
      const key = { gradeId, questionId: assignmentQuestionId(GRADED, position) };
      await db.gradeItem.upsert({
        where: { gradeId_questionId: key },
        update: item,
        create: { ...key, ...item },
      });
    }
    if (decided) approved += 1;
    else drafts += 1;
  }
  return { drafts, approved, released };
}
