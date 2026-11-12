// Practice answers of the whole class, so that class insights (WF-11) have
// something to count: for every student except the two main demo students
// (who have their own hand-written sessions), one short practice session per
// concept. Whether an answer is right follows the student's seeded mastery;
// wrong answers repeat the typical mistakes of the concept. Every answer is
// evaluated by the simulated AI exactly as the app does.
//
// Also seeds the insights proposed from those answers (FR-036).
import { CATALOG, type CatalogConcept } from "../../src/lib/ai/catalog";
import { mockAi } from "../../src/lib/ai/mock";
import { unit } from "../../src/lib/hash";
import { insightCandidates, insightDetail } from "../../src/lib/insights";
import { citation } from "../../src/lib/materials";
import { evaluateAnswer } from "../../src/lib/practice";
import { db, dayAt, emailKey, sid } from "./db";
import { conceptId, masteryRange } from "./learning";
import type { SeedPeople } from "./people";
import { questionId } from "./questions";

const OWN_STORY = new Set(["amine.tazi@schola.test", "sara.idrissi@schola.test"]);
/** The first four questions of a concept: two easy, two medium. */
const QUESTIONS = [0, 1, 2, 3];
const PREFIX = "seed-cls-";

const lowerFirst = (text: string) => text.charAt(0).toLowerCase() + text.slice(1);

/** What a student who has it wrong typically writes. */
function wrongText(concept: CatalogConcept, type: string, variant: number): string {
  const [first, second] = concept.pitfalls;
  if (type === "SHORT") {
    return [
      `I think ${lowerFirst(first)}`,
      second,
      "It is a topic from the lecture, but I cannot define it exactly.",
    ][variant % 3];
  }
  return [
    `${first} That is how I understood it from the lecture.`,
    `I believe that ${lowerFirst(second)} So it does not change much in practice.`,
  ][variant % 2];
}

export async function seedClassPractice(people: SeedPeople) {
  const questionIds = CATALOG.flatMap((course) =>
    course.concepts.flatMap((c) => QUESTIONS.map((i) => questionId(course.code, c.name, i)))
  );
  const questions = new Map(
    (
      await db.question.findMany({
        where: { id: { in: questionIds } },
        select: {
          id: true,
          type: true,
          difficulty: true,
          modelAnswer: true,
          sourcePage: true,
          material: { select: { fileName: true } },
          options: { orderBy: { position: "asc" }, select: { id: true, text: true, isCorrect: true } },
        },
      })
    ).map((q) => [q.id, q])
  );

  const sessions = [];
  const sessionConcepts = [];
  const attempts = [];
  for (const [rosterKey, emails] of people.roster) {
    const code = rosterKey.split("/")[0];
    const course = CATALOG.find((c) => c.code === code)!;
    for (const email of emails) {
      if (OWN_STORY.has(email)) continue;
      const studentId = people.userId.get(email)!;
      for (const concept of course.concepts) {
        const key = `${email}|${code}|${concept.name}`;
        const sessionId = sid("cls", emailKey(email), code, concept.name);
        const startedAt = dayAt(-(2 + Math.floor(unit(`${key}|day`) * 12)), 15);
        const level = masteryRange(email, concept.name)[1] / 100;
        let step = 0;

        for (const index of QUESTIONS) {
          const question = questions.get(questionId(code, concept.name, index));
          if (!question) continue;
          const chance = level + (question.difficulty === 1 ? 0.12 : -0.05);
          const firstRight = unit(`${key}|${index}`) < chance;
          const tries = firstRight
            ? [true]
            : [false, unit(`${key}|${index}|retry`) < 0.5];

          for (const [attemptNumber, right] of tries.entries()) {
            const variant = Math.floor(unit(`${key}|${index}|${attemptNumber}|v`) * 6);
            let chosen: { id: string; text: string; isCorrect: boolean } | undefined;
            let text: string;
            if (question.type === "MCQ") {
              const wrong = question.options.filter((o) => !o.isCorrect);
              // Most students who miss it fall for the same wrong option.
              chosen = right
                ? question.options.find((o) => o.isCorrect)
                : (variant < 4 ? wrong[0] : wrong[1]) ?? wrong[0];
              text = chosen?.text ?? "";
            } else if (right) {
              text =
                question.type === "SHORT"
                  ? concept.description
                  : `${concept.description} ${concept.keyPoints[0]} ${concept.keyPoints[1]}`;
            } else {
              text = wrongText(concept, question.type, variant);
            }
            const evaluated = await evaluateAnswer(
              mockAi,
              {
                type: question.type,
                modelAnswer: question.modelAnswer,
                conceptName: concept.name,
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
            step += 1;
            attempts.push({
              id: sid("cls", emailKey(email), code, concept.name, String(index), String(attemptNumber)),
              sessionId,
              questionId: question.id,
              answerText: text,
              selectedOptionId: chosen?.id ?? null,
              isCorrect: evaluated.isCorrect,
              score: evaluated.score,
              feedback: evaluated.feedback,
              difficulty: question.difficulty,
              createdAt: new Date(startedAt.getTime() + step * 2 * 60_000),
            });
          }
        }
        sessions.push({
          id: sessionId,
          studentId,
          courseId: people.courseId.get(course.code as never)!,
          kind: "PRACTICE" as const,
          startedAt,
          endedAt: new Date(startedAt.getTime() + (step + 1) * 2 * 60_000),
        });
        sessionConcepts.push({ sessionId, conceptId: conceptId(code, concept.name), position: 0 });
      }
    }
  }

  // Only seeded rows are replaced (their attempts go with the sessions).
  await db.practiceSession.deleteMany({ where: { id: { startsWith: PREFIX } } });
  await db.practiceSession.createMany({ data: sessions });
  await db.sessionConcept.createMany({ data: sessionConcepts });
  await db.attempt.createMany({ data: attempts });

  return { sessions: sessions.length, attempts: attempts.length, insights: await seedInsights(people) };
}

/** The insight accepted in the demo, so "across assessments" (FR-061) has an example. */
const ACCEPTED = { code: "CSC 2302", concept: "Nested loops" };

async function seedInsights(people: SeedPeople) {
  const reviewer = people.userId.get("leila.benali@schola.test")!;
  let created = 0;
  for (const course of CATALOG) {
    const courseId = people.courseId.get(course.code as never)!;
    const [rows, students, concepts] = await Promise.all([
      db.attempt.findMany({
        where: { session: { courseId } },
        orderBy: { createdAt: "asc" },
        select: {
          questionId: true,
          answerText: true,
          isCorrect: true,
          createdAt: true,
          session: { select: { studentId: true } },
          question: { select: { conceptId: true, type: true } },
        },
      }),
      db.user.findMany({
        where: { enrollments: { some: { section: { courseId } } } },
        select: { name: true },
      }),
      db.concept.findMany({ where: { courseId }, select: { id: true, name: true } }),
    ]);
    const nameOf = new Map(concepts.map((c) => [c.id, c.name]));
    const candidates = insightCandidates(
      rows.map((r) => ({
        studentId: r.session.studentId,
        questionId: r.questionId,
        conceptId: r.question.conceptId,
        answer: r.answerText,
        isCorrect: r.isCorrect,
        at: r.createdAt,
        written: r.question.type !== "MCQ",
      })),
      students.map((s) => s.name)
    );
    for (const candidate of candidates) {
      const conceptName = nameOf.get(candidate.conceptId);
      if (!conceptName) continue;
      const existing = await db.insight.findUnique({
        where: { courseId_conceptId: { courseId, conceptId: candidate.conceptId } },
        select: { id: true, status: true },
      });
      if (existing) {
        // Keep whatever the instructor decided; only refresh open proposals.
        if (existing.status !== "PROPOSED") continue;
        await db.$transaction([
          db.insightEvidence.deleteMany({ where: { insightId: existing.id } }),
          db.insight.update({
            where: { id: existing.id },
            data: {
              detail: insightDetail(candidate),
              affected: candidate.affected,
              answered: candidate.answered,
              evidence: {
                create: candidate.evidence.map((e, position) => ({ ...e, position })),
              },
            },
          }),
        ]);
        continue;
      }
      const accepted = course.code === ACCEPTED.code && conceptName === ACCEPTED.concept;
      await db.insight.create({
        data: {
          id: sid("insight", course.code, conceptName),
          courseId,
          conceptId: candidate.conceptId,
          title: await mockAi.nameMisconception({
            conceptName,
            incorrectAnswers: candidate.incorrectAnswers,
          }),
          detail: insightDetail(candidate),
          affected: candidate.affected,
          answered: candidate.answered,
          status: accepted ? "ACCEPTED" : "PROPOSED",
          note: accepted ? "Revisit with a counting exercise before Quiz 3." : "",
          reviewedById: accepted ? reviewer : null,
          reviewedAt: accepted ? new Date() : null,
          evidence: {
            create: candidate.evidence.map((e, position) => ({ ...e, position })),
          },
        },
      });
      created += 1;
    }
  }
  return { created, total: await db.insight.count() };
}
