// Demo course chat (WF-17: FR-060): Dr. Benali's conversation about CSC 2302,
// as in the wireframe — a question about nested-loop complexity and a
// follow-up about earlier work. The answers are made by the same code the app
// uses, from the seeded statistics, so their numbers match class insights.
// Re-seeding puts these messages back as written; messages added in the app
// afterwards are kept.
import { answerCourseQuestion } from "../../src/lib/ai/course-assistant";
import { db as appDb } from "../../src/lib/db";
import { answerHref, courseFacts } from "../../src/server/course-assistant";
import { dayAt, db, sid } from "./db";
import type { SeedPeople } from "./people";

const COURSE = "CSC 2302";
const INSTRUCTOR = "leila.benali@schola.test";
const QUESTIONS = [
  "Why are students missing nested-loop complexity?",
  "What about earlier assignments and quizzes?",
];

export async function seedCourseChat(people: SeedPeople) {
  const course = await db.course.findUniqueOrThrow({ where: { code: COURSE }, select: { id: true } });
  const userId = people.userId.get(INSTRUCTOR)!;
  try {
    const facts = await courseFacts(course.id);
    let topic: string | null = null;
    let at = dayAt(-1, 10).getTime();
    let messages = 0;
    for (const [index, question] of QUESTIONS.entries()) {
      const answer = answerCourseQuestion({ question, facts, topicConceptId: topic });
      topic = answer.conceptId ?? topic;
      const link = answer.link ? answerHref(course.id, answer.link) : null;
      const rows = [
        { author: "INSTRUCTOR" as const, text: question, headline: null, linkLabel: null, linkHref: null, conceptId: null },
        {
          author: "SCHOLA" as const,
          text: answer.text,
          headline: answer.headline,
          linkLabel: answer.link?.label ?? null,
          linkHref: link,
          conceptId: topic,
        },
      ];
      for (const [part, row] of rows.entries()) {
        const id = sid("course-chat", COURSE, "leila", String(index), String(part));
        const data = { ...row, courseId: course.id, userId, createdAt: new Date((at += 60_000)) };
        await db.courseChatMessage.upsert({ where: { id }, update: data, create: { id, ...data } });
        messages += 1;
      }
    }
    return { messages };
  } finally {
    // The app's own database client was used for the statistics.
    await appDb.$disconnect();
  }
}
