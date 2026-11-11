// Question scores for the quizzes that were already taken, and the
// per-concept reasons students see once results are released.
import { mockAi } from "../../src/lib/ai/mock";
import { breakdownByConcept } from "../../src/lib/assessments";
import { unit } from "../../src/lib/hash";
import { db, emailKey } from "./db";
import { conceptId, masteryRange, quizId, QUIZZES } from "./learning";
import type { SeedPeople } from "./people";

/** Fixed scores for the main demo student, per question. */
const DEMO_SCORES: Record<string, number[]> = {
  // 11 / 20: strong on time complexity and trees, weak on nested loops and recursion.
  "amine.tazi|CSC 2302|Quiz 2": [3, 2, 1, 1, 1, 3],
  // 12 / 20: confuses cash receipt with earned revenue.
  "amine.tazi|ACC 2301|Quiz 1": [5, 4, 1, 2],
};

export async function seedScores(people: SeedPeople) {
  let scores = 0;
  for (const quiz of QUIZZES.filter((q) => q.day < 0)) {
    const assessmentId = quizId(quiz.code, quiz.title);
    const questions = await db.assessmentQuestion.findMany({
      where: { assessmentId },
      orderBy: { position: "asc" },
      select: { id: true, maxPoints: true, conceptId: true, concept: { select: { name: true } } },
    });
    // How far through the six seeded weeks the quiz was taken.
    const progress = Math.max(0, Math.min(1, 1 - -quiz.day / 7 / 5));

    for (const email of people.roster.get(`${quiz.code}/Section A`) ?? []) {
      const studentId = people.userId.get(email)!;
      const fixed = DEMO_SCORES[`${emailKey(email)}|${quiz.code}|${quiz.title}`];
      const earned = new Map<string, number>();
      for (const [index, question] of questions.entries()) {
        const [concept, max] = quiz.questions[index];
        const [start, end] = masteryRange(email, concept);
        const level = (start + (end - start) * progress) / 100;
        const noise = (unit(`${email}|${quiz.code}|${quiz.title}|${index}`) - 0.5) * 0.36;
        const points = fixed?.[index] ?? Math.round(Math.max(0, Math.min(1, level + noise)) * max);
        earned.set(question.id, points);
        const key = { questionId: question.id, studentId };
        await db.assessmentScore.upsert({
          where: { questionId_studentId: key },
          update: { points },
          create: { ...key, points },
        });
        scores += 1;
      }

      for (const part of breakdownByConcept(questions, earned)) {
        const name = questions.find((q) => q.conceptId === part.conceptId)!.concept!.name;
        const reason = await mockAi.explainLostPoints({
          conceptName: name,
          earned: part.earned,
          max: part.max,
        });
        const id = { assessmentId, studentId, conceptId: conceptId(quiz.code, name) };
        await db.assessmentFeedback.upsert({
          where: { assessmentId_studentId_conceptId: id },
          update: { reason },
          create: { ...id, reason },
        });
      }
    }
  }
  return { scores };
}
